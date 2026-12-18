import { randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { asDiverId } from '../../src/common/auth/diver-id';
import { BuddiesService } from '../../src/modules/buddies/buddies.service';
import { DiveShare } from '../../src/modules/dive-shares/dive-share.entity';
import { DiveSitesService } from '../../src/modules/dive-sites/dive-sites.service';
import { DiveEvent } from '../../src/modules/dives/dive-event.entity';
import { DiveLogService } from '../../src/modules/dives/dive-log.service';
import { DiveParticipation } from '../../src/modules/dives/dive-participation.entity';
import { DiveWriteService } from '../../src/modules/dives/dive-write.service';
import { DivesService } from '../../src/modules/dives/dives.service';
import { diveWrite, Fixtures, recentPull, SYNC_SETTINGS_90_DAYS } from './support/fixtures';
import { createTestDataSource, resetDatabase } from './support/test-database';

// Deletion of a dive by the web (`DELETE /api/dives/:id`, D-43): `DivesService.deleteDive` and its
// 404 in `DiveWriteService.delete`, on the `_test` database. The HTTP contract has its e2e spec,
// the A/B isolation its line in the authorization matrix.

describe('dive deletion (db)', () => {
  let dataSource: DataSource;
  let fixtures: Fixtures;
  let dives: DivesService;
  let writes: DiveWriteService;

  beforeAll(async () => {
    dataSource = await createTestDataSource().initialize();
    fixtures = new Fixtures(dataSource);
    dives = new DivesService(dataSource, SYNC_SETTINGS_90_DAYS);
    writes = new DiveWriteService(
      dataSource,
      dives,
      new DiveSitesService(dataSource, SYNC_SETTINGS_90_DAYS),
      new BuddiesService(dataSource, SYNC_SETTINGS_90_DAYS),
      new DiveLogService(dataSource),
    );
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  /** A live dive of a new diver, written as the services write it. */
  async function liveDive() {
    const diver = await fixtures.diver();
    const site = await fixtures.site(diver.id);
    const write = diveWrite(site.id);
    await dives.upsertDive(diver.id, write, recentPull());
    return { diver, eventId: write.event.id, participationId: write.participation.id };
  }

  /** Both rows of a dive: `deleted_at`, and `updated_at` at the microsecond. */
  async function stateOf(eventId: string, participationId: string) {
    const event = await dataSource.manager.findOneByOrFail(DiveEvent, { id: eventId });
    const participation = await dataSource.manager.findOneByOrFail(DiveParticipation, {
      id: participationId,
    });
    return {
      event: {
        deletedAt: event.deletedAt,
        updatedAt: await fixtures.updatedAt(DiveEvent, eventId),
      },
      participation: {
        deletedAt: participation.deletedAt,
        updatedAt: await fixtures.updatedAt(DiveParticipation, participationId),
      },
    };
  }

  it('tombstones the event and the participation of an own live dive with one server instant', async () => {
    const { diver, eventId, participationId } = await liveDive();

    const before = new Date();
    await expect(dives.deleteDive(diver.id, eventId)).resolves.toBe(true);
    const after = new Date();

    const { event, participation } = await stateOf(eventId, participationId);
    expect(event.deletedAt).toBeInstanceOf(Date);
    expect(event.deletedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(event.deletedAt?.getTime()).toBeLessThanOrEqual(after.getTime());
    expect(participation.deletedAt).toEqual(event.deletedAt);
  });

  it('is idempotent: a second deletion answers true and writes nothing', async () => {
    const { diver, eventId, participationId } = await liveDive();
    await writes.delete(diver.id, eventId);
    const deleted = await stateOf(eventId, participationId);

    await expect(dives.deleteDive(diver.id, eventId)).resolves.toBe(true);
    await expect(writes.delete(diver.id, eventId)).resolves.toBeUndefined();

    // Neither `deleted_at` nor `updated_at` moved: no new row for the pull to serve.
    expect(await stateOf(eventId, participationId)).toEqual(deleted);
  });

  it("answers false (then 404) for an unknown id and for another diver's dive, leaving it intact", async () => {
    const me = await fixtures.diver();
    const other = await liveDive();
    const untouched = await stateOf(other.eventId, other.participationId);

    await expect(dives.deleteDive(me.id, randomUUID())).resolves.toBe(false);
    await expect(dives.deleteDive(me.id, other.eventId)).resolves.toBe(false);
    await expect(writes.delete(me.id, other.eventId)).rejects.toThrow(NotFoundException);
    await expect(writes.delete(me.id, randomUUID())).rejects.toThrow(NotFoundException);

    expect(await stateOf(other.eventId, other.participationId)).toEqual(untouched);
    expect(untouched.event.deletedAt).toBeNull();
  });

  it('completes a partially tombstoned dive, the tombstone already there keeping its instant', async () => {
    const eventOnly = await liveDive();
    await fixtures.ageTombstone('dive_events', eventOnly.eventId, 1);
    const participationOnly = await liveDive();
    await fixtures.ageTombstone('dive_participations', participationOnly.participationId, 1);
    const eventBefore = await stateOf(eventOnly.eventId, eventOnly.participationId);
    const participationBefore = await stateOf(
      participationOnly.eventId,
      participationOnly.participationId,
    );

    await expect(dives.deleteDive(eventOnly.diver.id, eventOnly.eventId)).resolves.toBe(true);
    await expect(
      dives.deleteDive(participationOnly.diver.id, participationOnly.eventId),
    ).resolves.toBe(true);

    const eventAfter = await stateOf(eventOnly.eventId, eventOnly.participationId);
    expect(eventAfter.event).toEqual(eventBefore.event);
    expect(eventAfter.participation.deletedAt).toBeInstanceOf(Date);
    expect(eventAfter.participation.deletedAt?.getTime()).toBeGreaterThan(
      eventBefore.event.deletedAt?.getTime() ?? Infinity,
    );

    const participationAfter = await stateOf(
      participationOnly.eventId,
      participationOnly.participationId,
    );
    expect(participationAfter.participation).toEqual(participationBefore.participation);
    expect(participationAfter.event.deletedAt).toBeInstanceOf(Date);
  });

  it("refuses to tombstone another diver's dive, before writing anything", async () => {
    const me = await fixtures.diver();
    const other = await liveDive();
    const recipient = await fixtures.diver();
    await dataSource.manager.insert(DiveShare, {
      sourceEventId: other.eventId,
      recipientId: recipient.id,
      status: 'pending',
    });
    const untouched = await stateOf(other.eventId, other.participationId);

    // A caller that would skip the `own` check of `findDiveForWriteIn` (the lookup is made as B).
    await expect(
      dataSource.transaction(async (manager) => {
        const lookup = await dives.findDiveForWriteIn(
          manager,
          asDiverId(other.diver.id),
          other.eventId,
        );
        if (lookup.status !== 'own') {
          throw new Error('Expected the dive of B');
        }
        await dives.tombstoneDiveIn(manager, asDiverId(me.id), lookup.dive);
      }),
    ).rejects.toThrow("tombstoneDiveIn: the dive is not the diver's");

    expect(await stateOf(other.eventId, other.participationId)).toEqual(untouched);
    expect(
      await dataSource.manager.findBy(DiveShare, { sourceEventId: other.eventId }),
    ).toMatchObject([{ recipientId: recipient.id, status: 'pending' }]);
  });
});
