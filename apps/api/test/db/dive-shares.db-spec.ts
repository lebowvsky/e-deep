import { randomBytes, randomUUID } from 'node:crypto';
import type { DiveWriteBuddy, DiveWriteRequest } from '@e-deep/shared';
import { NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { asDiverId } from '../../src/common/auth/diver-id';
import type { SyncInstant } from '../../src/common/sync/sync-instant';
import {
  BuddyLinkConflictError,
  InvalidReferenceError,
  ShareUnavailableError,
} from '../../src/common/errors/domain-errors';
import { Buddy } from '../../src/modules/buddies/buddy.entity';
import { BuddiesService } from '../../src/modules/buddies/buddies.service';
import { BlocksService } from '../../src/modules/connections/blocks.service';
import { ConnectionsService } from '../../src/modules/connections/connections.service';
import { InviteCodesService } from '../../src/modules/connections/invite-codes.service';
import { DashboardService } from '../../src/modules/dashboard/dashboard.service';
import { DiveShare } from '../../src/modules/dive-shares/dive-share.entity';
import { SharesService } from '../../src/modules/dive-shares/shares.service';
import { DiveSite } from '../../src/modules/dive-sites/dive-site.entity';
import { DiveSitesService } from '../../src/modules/dive-sites/dive-sites.service';
import { Diver } from '../../src/modules/divers/diver.entity';
import { DiveLogService } from '../../src/modules/dives/dive-log.service';
import { DiveWriteService } from '../../src/modules/dives/dive-write.service';
import { DivesService } from '../../src/modules/dives/dives.service';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import type { UncheckedChange } from '../../src/modules/sync/sync-push-request';
import { SyncPushService } from '../../src/modules/sync/sync-push.service';
import { diveWriteRequest } from '../support/dive-write-request';
import {
  diveWrite,
  Fixtures,
  buddyWrite,
  shiftSyncInstant,
  SYNC_SETTINGS_90_DAYS,
  syncInstantAt,
} from './support/fixtures';
import { selectRows } from './support/sql';
import { createTestDataSource, resetDatabase } from './support/test-database';

// Dive proposals between connected divers (D-46, D-51, D-52, D80, RG-51 to RG-55,
// docs/plans/buddy-connections.md lot 2), on the `_test` database.

type Member = Awaited<ReturnType<Fixtures['diver']>>;

describe('dive proposals (db)', () => {
  let dataSource: DataSource;
  let fixtures: Fixtures;
  let dives: DivesService;
  let buddies: BuddiesService;
  let writes: DiveWriteService;
  let diveLog: DiveLogService;
  let shares: SharesService;
  let connections: ConnectionsService;
  let blocks: BlocksService;
  let notifications: NotificationsService;
  let pushes: SyncPushService;

  beforeAll(async () => {
    dataSource = await createTestDataSource().initialize();
    fixtures = new Fixtures(dataSource);
    dives = new DivesService(dataSource);
    buddies = new BuddiesService(dataSource);
    diveLog = new DiveLogService(dataSource);
    const sites = new DiveSitesService(dataSource);
    writes = new DiveWriteService(dataSource, dives, sites, buddies, diveLog);
    pushes = new SyncPushService(dataSource, SYNC_SETTINGS_90_DAYS, sites, dives, writes);
    shares = new SharesService(dataSource);
    connections = new ConnectionsService(
      dataSource,
      new InviteCodesService(dataSource, {
        tokenKey: randomBytes(32),
        webPublicUrl: 'https://edeep.example.test',
      }),
      buddies,
    );
    blocks = new BlocksService(dataSource, connections);
    notifications = new NotificationsService(dataSource);
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  beforeEach(async () => {
    await resetDatabase(dataSource);
  });

  /** A diver with a contact linked to each of `linked` (raw rows: the setup, not the rule). */
  async function senderWithTeam(linked: readonly Member[]) {
    const sender = await fixtures.diver({ firstName: 'Marine', lastName: 'Rousseau' });
    const site = await fixtures.site(sender.id, {
      name: 'Revellata',
      locality: 'Calvi',
      region: 'Corse',
      area: 'Méditerranée',
      latitude: 42.58,
      longitude: 8.725,
      type: 'tombant',
    });
    const contacts: Buddy[] = [];
    for (const diver of linked) {
      contacts.push(
        await fixtures.buddy(sender.id, {
          firstName: 'Private',
          lastName: 'Contactname',
          linkedDiverId: diver.id,
        }),
      );
    }
    return { sender, site, contacts };
  }

  /** The sender records a dive with `contacts` in the team (existing contacts). */
  async function record(
    senderId: string,
    siteId: string,
    contacts: readonly Buddy[],
    overrides: Partial<DiveWriteRequest> = {},
  ): Promise<DiveWriteRequest> {
    const request = {
      ...diveWriteRequest({
        event: { siteId, weather: 'SUNNY', diveCenter: 'Calvi Plongée', airTemperatureC: 24.5 },
        participation: { notes: 'secret health notes', maxDepthM: 41.5 },
        observations: [{ label: 'Mérou', count: 3 }],
        buddies: contacts.map(member),
      }),
      ...overrides,
    };
    await writes.create(asDiverId(senderId), request);
    return request;
  }

  function member(contact: Buddy): DiveWriteBuddy {
    return {
      id: contact.id,
      firstName: contact.firstName,
      lastName: contact.lastName,
      levelCode: null,
      isNew: false,
    };
  }

  async function sharesOf(eventId: string) {
    return selectRows<{ recipient_id: string; status: string }>(
      dataSource,
      'SELECT recipient_id, status FROM dive_shares WHERE source_event_id = $1 ORDER BY recipient_id',
      [eventId],
    );
  }

  async function shareOf(eventId: string, recipientId: string): Promise<DiveShare> {
    return dataSource.manager.findOneByOrFail(DiveShare, {
      sourceEventId: eventId,
      recipientId,
    });
  }

  /** A sender and a connected recipient, with one proposal pending. */
  async function proposal() {
    const recipient = await fixtures.diver({ firstName: 'Lucas', lastName: 'Bernard' });
    const { sender, site, contacts } = await senderWithTeam([recipient]);
    await fixtures.connection(sender.id, recipient.id);
    const source = await record(sender.id, site.id, contacts);
    const share = await shareOf(source.event.id, recipient.id);
    return { sender, recipient, site, contacts, source, share };
  }

  /** The recipient records their own dive from the proposal, with the sender as a linked contact. */
  function acceptance(
    share: DiveShare,
    senderId: string,
    overrides: Partial<DiveWriteRequest> = {},
  ): DiveWriteRequest {
    const siteId = randomUUID();
    return {
      ...diveWriteRequest({
        event: { siteId },
        site: {
          id: siteId,
          name: 'Revellata',
          isNew: true,
          details: {
            locality: 'Calvi',
            region: 'Corse',
            area: 'Méditerranée',
            latitude: 42.58,
            longitude: 8.725,
            type: 'tombant',
          },
        },
        buddies: [
          {
            id: randomUUID(),
            firstName: 'Marine',
            lastName: 'Rousseau',
            levelCode: null,
            isNew: true,
            linkedDiverId: senderId,
          },
        ],
        fromShareId: share.id,
      }),
      ...overrides,
    };
  }

  async function count(table: string): Promise<number> {
    const [row] = await selectRows<{ count: number }>(
      dataSource,
      `SELECT count(*)::int AS count FROM ${table}`,
    );
    return row?.count ?? 0;
  }

  describe('reconciliation on each write (RG-51)', () => {
    it('proposes the dive to the linked contacts with an accepted connection and no block only', async () => {
      const [friend, asked, blocked, deleted] = [
        await fixtures.diver(),
        await fixtures.diver(),
        await fixtures.diver(),
        await fixtures.diver(),
      ];
      const { sender, site, contacts } = await senderWithTeam([friend, asked, blocked]);
      await fixtures.connection(sender.id, friend.id);
      await fixtures.connection(sender.id, asked.id, 'pending');
      await fixtures.connection(sender.id, blocked.id);
      await fixtures.block(blocked.id, sender.id);
      await fixtures.connection(sender.id, deleted.id);
      const removed = await fixtures.buddy(sender.id, {
        linkedDiverId: deleted.id,
        deletedAt: new Date(),
      });
      const unlinked = await fixtures.buddy(sender.id);

      const source = await record(sender.id, site.id, [...contacts, unlinked]);

      expect(await sharesOf(source.event.id)).toEqual([
        { recipient_id: friend.id, status: 'pending' },
      ]);
      expect(removed.deletedAt).not.toBeNull();
    });

    it('follows the team: a member removed loses the pending proposal, added back gets it again', async () => {
      const { sender, recipient, site, contacts, source } = await proposal();

      await writes.replace(asDiverId(sender.id), source.event.id, { ...source, buddies: [] });
      expect(await sharesOf(source.event.id)).toEqual([]);

      await writes.replace(asDiverId(sender.id), source.event.id, {
        ...source,
        buddies: contacts.map(member),
      });
      expect(await sharesOf(source.event.id)).toEqual([
        { recipient_id: recipient.id, status: 'pending' },
      ]);
      expect(site).toBeDefined();
    });

    it('never proposes a declined dive again, and never touches an accepted one', async () => {
      const { sender, recipient, source, share } = await proposal();
      await shares.decline(recipient.id, share.id);

      await writes.replace(asDiverId(sender.id), source.event.id, {
        ...source,
        participation: { ...source.participation, durationMin: 40 },
      });
      expect(await sharesOf(source.event.id)).toEqual([
        { recipient_id: recipient.id, status: 'declined' },
      ]);

      const other = await proposal();
      await writes.create(asDiverId(other.recipient.id), acceptance(other.share, other.sender.id));
      await writes.replace(asDiverId(other.sender.id), other.source.event.id, {
        ...other.source,
        buddies: [],
      });
      expect(await sharesOf(other.source.event.id)).toEqual([
        { recipient_id: other.recipient.id, status: 'accepted' },
      ]);
    });

    it('withdraws the pending proposal of a deleted dive, and the inbox hides it', async () => {
      const first = await proposal();
      await dives.deleteDive(first.sender.id, first.source.event.id);

      await expect(shares.list(first.recipient.id)).resolves.toEqual({ shares: [] });
      await expect(shares.prefill(first.recipient.id, first.share.id)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('DELETE of a dive withdraws its pending proposals only; the recipient’s count drops (D85)', async () => {
      const [waiting, accepting, declining] = [
        await fixtures.diver(),
        await fixtures.diver(),
        await fixtures.diver(),
      ];
      const { sender, site, contacts } = await senderWithTeam([waiting, accepting, declining]);
      for (const recipient of [waiting, accepting, declining]) {
        await fixtures.connection(sender.id, recipient.id);
      }
      const source = await record(sender.id, site.id, contacts);
      await shares.decline(declining.id, (await shareOf(source.event.id, declining.id)).id);
      await writes.create(
        asDiverId(accepting.id),
        acceptance(await shareOf(source.event.id, accepting.id), sender.id),
      );
      const accepted = await shareOf(source.event.id, accepting.id);
      const declined = await shareOf(source.event.id, declining.id);
      await expect(notifications.count(waiting.id)).resolves.toMatchObject({ proposals: 1 });

      await writes.delete(asDiverId(sender.id), source.event.id);

      expect(await sharesOf(source.event.id)).toEqual(
        [
          { recipient_id: accepting.id, status: 'accepted' },
          { recipient_id: declining.id, status: 'declined' },
        ].sort((left, right) => left.recipient_id.localeCompare(right.recipient_id)),
      );
      // Kept as they were, to the instant of their answer.
      expect(await shareOf(source.event.id, accepting.id)).toEqual(accepted);
      expect(await shareOf(source.event.id, declining.id)).toEqual(declined);
      await expect(notifications.count(waiting.id)).resolves.toMatchObject({ proposals: 0 });
      // The accepted dive of the recipient is its own: it stays.
      await expect(diveLog.findAll(asDiverId(accepting.id))).resolves.toMatchObject({
        dives: [expect.anything()],
      });
    });

    it('creates nothing for a write rejected as stale (D-12 a)', async () => {
      const recipient = await fixtures.diver();
      const { sender, site, contacts } = await senderWithTeam([recipient]);
      await fixtures.connection(sender.id, recipient.id);
      const write = diveWrite(site.id);
      await dives.upsertDive(sender.id, write);
      await dives.deleteDive(sender.id, write.event.id);

      const result = await dives.upsertDive(sender.id, {
        ...write,
        event: { ...write.event, baseUpdatedAt: syncInstantAt(new Date(Date.now() - 3_600_000)) },
        participation: {
          ...write.participation,
          baseUpdatedAt: syncInstantAt(new Date(Date.now() - 3_600_000)),
        },
        buddyIds: contacts.map((contact) => contact.id),
      });

      expect(result.status).toBe('rejected');
      expect(await count('dive_shares')).toBe(0);
    });

    it('lets two concurrent writes of the same dive run without deadlock', async () => {
      const [first, second] = [await fixtures.diver(), await fixtures.diver()];
      const { sender, site, contacts } = await senderWithTeam([first, second]);
      await fixtures.connection(sender.id, first.id);
      await fixtures.connection(sender.id, second.id);
      const source = await record(sender.id, site.id, contacts);
      const [one, other] = contacts;
      if (one === undefined || other === undefined) {
        throw new Error('Two contacts expected');
      }

      for (let round = 0; round < 6; round += 1) {
        const results = await Promise.allSettled([
          writes.replace(asDiverId(sender.id), source.event.id, {
            ...source,
            buddies: [member(one)],
          }),
          writes.replace(asDiverId(sender.id), source.event.id, {
            ...source,
            buddies: [member(other), member(one)],
          }),
        ]);
        expect(
          results.flatMap((result) =>
            result.status === 'rejected' ? [String(result.reason)] : [],
          ),
        ).toEqual([]);
      }
      // The last write wins, and the proposals follow it.
      expect((await sharesOf(source.event.id)).length).toBeGreaterThanOrEqual(1);
    }, 30_000);
  });

  describe('reconciliation by the sync push (D85, D-54)', () => {
    /** A UUIDv7 shape (version nibble 7): an id the mobile app creates (D-45 amended). */
    function uuidV7(): string {
      const id = randomUUID();
      return `${id.slice(0, 14)}7${id.slice(15)}`;
    }

    /** The results of a push of `changes` by `diverId`, its last pull just now. */
    async function push(diverId: string, changes: readonly UncheckedChange[]) {
      const { results } = await pushes.push(asDiverId(diverId), {
        lastPulledAt: syncInstantAt(new Date()),
        changes,
      });
      return results;
    }

    /** A `dive` change of `request`, as the mobile app sends it (no proposal, no link, D85). */
    function syncDive(request: DiveWriteRequest, baseUpdatedAt: string | null): UncheckedChange {
      const { event, participation, observations, site } = request;
      return {
        kind: 'dive',
        record: {
          event,
          participation,
          observations,
          site,
          buddies: request.buddies.map(({ id, firstName, lastName, levelCode, isNew }) => ({
            id,
            firstName,
            lastName,
            levelCode,
            isNew,
          })),
          baseUpdatedAt,
        },
      };
    }

    /** The base the pull gives the client: `max(event.updated_at, participation.updated_at)`. */
    async function baseOf(diverId: string, eventId: string): Promise<SyncInstant> {
      const base = await dives.readDiveUpdatedAtIn(dataSource.manager, asDiverId(diverId), eventId);
      if (base === null) {
        throw new Error('Dive not found');
      }
      return base;
    }

    it('a creation proposes the dive to the linked contacts with an accepted connection, like the web', async () => {
      const [friend, asked] = [await fixtures.diver(), await fixtures.diver()];
      const { sender, site, contacts } = await senderWithTeam([friend, asked]);
      await fixtures.connection(sender.id, friend.id);
      await fixtures.connection(sender.id, asked.id, 'pending');
      const unlinked = await fixtures.buddy(sender.id);
      const request = diveWriteRequest({
        event: { id: uuidV7(), siteId: site.id },
        buddies: [...contacts, unlinked].map(member),
      });

      const results = await push(sender.id, [syncDive(request, null)]);

      expect(results).toEqual([
        { status: 'applied', id: request.event.id, updatedAt: expect.any(String) as unknown },
      ]);
      expect(await sharesOf(request.event.id)).toEqual([
        { recipient_id: friend.id, status: 'pending' },
      ]);
    });

    it('an update follows the team: a member removed loses the pending proposal, added back gets it again', async () => {
      const { sender, recipient, contacts, source } = await proposal();

      const removed = await push(sender.id, [
        syncDive({ ...source, buddies: [] }, await baseOf(sender.id, source.event.id)),
      ]);
      expect(removed[0]).toMatchObject({ status: 'applied' });
      expect(await sharesOf(source.event.id)).toEqual([]);

      const added = await push(sender.id, [
        syncDive(
          { ...source, buddies: contacts.map(member) },
          await baseOf(sender.id, source.event.id),
        ),
      ]);
      expect(added[0]).toMatchObject({ status: 'applied' });
      expect(await sharesOf(source.event.id)).toEqual([
        { recipient_id: recipient.id, status: 'pending' },
      ]);
    });

    it('a dive-delete withdraws the pending proposals only, like DELETE /api/dives/:id', async () => {
      const [waiting, accepting, declining] = [
        await fixtures.diver(),
        await fixtures.diver(),
        await fixtures.diver(),
      ];
      const { sender, site, contacts } = await senderWithTeam([waiting, accepting, declining]);
      for (const recipient of [waiting, accepting, declining]) {
        await fixtures.connection(sender.id, recipient.id);
      }
      const source = await record(sender.id, site.id, contacts);
      await shares.decline(declining.id, (await shareOf(source.event.id, declining.id)).id);
      await writes.create(
        asDiverId(accepting.id),
        acceptance(await shareOf(source.event.id, accepting.id), sender.id),
      );
      const accepted = await shareOf(source.event.id, accepting.id);
      const declined = await shareOf(source.event.id, declining.id);

      const results = await push(sender.id, [
        {
          kind: 'dive-delete',
          fields: { id: source.event.id, baseUpdatedAt: await baseOf(sender.id, source.event.id) },
        },
      ]);

      expect(results[0]).toMatchObject({ status: 'applied', id: source.event.id });
      expect(await sharesOf(source.event.id)).toEqual(
        [
          { recipient_id: accepting.id, status: 'accepted' },
          { recipient_id: declining.id, status: 'declined' },
        ].sort((left, right) => left.recipient_id.localeCompare(right.recipient_id)),
      );
      expect(await shareOf(source.event.id, accepting.id)).toEqual(accepted);
      expect(await shareOf(source.event.id, declining.id)).toEqual(declined);
      await expect(notifications.count(waiting.id)).resolves.toMatchObject({ proposals: 0 });
    });

    it('a rejected or invalid push touches no proposal', async () => {
      const { sender, recipient, source, share } = await proposal();
      const base = await baseOf(sender.id, source.event.id);
      const stale = shiftSyncInstant(base, -1n);
      const withoutTeam = { ...source, buddies: [] };

      const results = await push(sender.id, [
        syncDive(withoutTeam, stale),
        syncDive(withoutTeam, null),
        syncDive(
          { ...withoutTeam, participation: { ...source.participation, maxDepthM: -1 } },
          base,
        ),
        { kind: 'dive-delete', fields: { id: source.event.id, baseUpdatedAt: stale } },
      ]);

      expect(results.map((result) => result.status)).toEqual([
        'rejected',
        'rejected',
        'invalid',
        'rejected',
      ]);
      expect(await sharesOf(source.event.id)).toEqual([
        { recipient_id: recipient.id, status: 'pending' },
      ]);
      expect(await shareOf(source.event.id, recipient.id)).toEqual(share);
      expect(await baseOf(sender.id, source.event.id)).toBe(base);
    });

    it('a stale restore of a deleted dive proposes nothing again', async () => {
      const { sender, contacts, source } = await proposal();
      const base = await baseOf(sender.id, source.event.id);
      await writes.delete(asDiverId(sender.id), source.event.id);

      const results = await push(sender.id, [
        syncDive({ ...source, buddies: contacts.map(member) }, base),
      ]);

      expect(results[0]).toMatchObject({ status: 'rejected', reason: 'stale-restore' });
      expect(await sharesOf(source.event.id)).toEqual([]);
    });
  });

  describe('inbox and pre-filling (GET /api/shares, /api/shares/:id)', () => {
    it('lists the pending proposals whose dive exists, newest first', async () => {
      const first = await proposal();
      const second = await proposal();
      await fixtures.connection(first.sender.id, second.recipient.id);
      const again = await record(first.sender.id, first.site.id, [
        await fixtures.buddy(first.sender.id, { linkedDiverId: second.recipient.id }),
      ]);

      const list = await shares.list(second.recipient.id);

      expect(list.shares.map((share) => share.sender.firstName)).toEqual(['Marine', 'Marine']);
      expect(list.shares[0]).toEqual({
        id: (await shareOf(again.event.id, second.recipient.id)).id,
        sender: { firstName: 'Marine', lastName: 'Rousseau', avatarUrl: null },
        startedAt: '2026-04-09T08:05:00.000Z',
        utcOffsetMinutes: 120,
        siteName: 'Revellata',
        site: {
          name: 'Revellata',
          locality: 'Calvi',
          region: 'Corse',
          latitude: 42.58,
          longitude: 8.725,
        },
        entryType: null,
        seaState: null,
        diveCenter: 'Calvi Plongée',
        team: [{ diverId: first.sender.id, firstName: 'Marine', lastName: 'Rousseau' }],
        createdAt: expect.any(String) as unknown,
      });
    });

    it('gives each listed proposal the event, the site and the team of its pre-filling, nothing more (D84)', async () => {
      const recipient = await fixtures.diver({ firstName: 'Lucas', lastName: 'Bernard' });
      const common = await fixtures.diver({ firstName: 'Thao', lastName: 'Nguyen' });
      const stranger = await fixtures.diver({ firstName: 'Zed', lastName: 'Unknown' });
      const { sender, site, contacts } = await senderWithTeam([recipient, common, stranger]);
      for (const diver of [recipient, common, stranger]) {
        await fixtures.connection(sender.id, diver.id);
      }
      await fixtures.connection(recipient.id, common.id);
      const unlinked = await fixtures.buddy(sender.id, { lastName: 'Thirdparty' });
      const source = diveWriteRequest({
        event: {
          siteId: site.id,
          entryType: 'BOAT',
          seaState: 'SLIGHT',
          diveCenter: 'Calvi Plongée',
          weather: 'SUNNY',
        },
        participation: { notes: 'secret health notes', maxDepthM: 41.5 },
        observations: [{ label: 'Mérou', count: 3 }],
        buddies: [...contacts, unlinked].map(member),
      });
      await writes.create(asDiverId(sender.id), source);
      // A second sender, whose team holds the recipient only.
      const other = await fixtures.diver({ firstName: 'Élise', lastName: 'Marchand' });
      await fixtures.connection(other.id, recipient.id);
      const otherSite = await fixtures.site(other.id, {
        name: 'Grand Congloué',
        locality: 'Riou',
        region: 'Marseille',
        latitude: 43.177,
        longitude: 5.402,
      });
      await record(other.id, otherSite.id, [
        await fixtures.buddy(other.id, { lastName: 'Contactname', linkedDiverId: recipient.id }),
      ]);

      const list = await shares.list(recipient.id);

      expect(list.shares).toHaveLength(2);
      const [latest, first] = list.shares;
      if (latest === undefined || first === undefined) {
        throw new Error('Two proposals expected');
      }
      for (const summary of list.shares) {
        expect(Object.keys(summary).sort()).toEqual([
          'createdAt',
          'diveCenter',
          'entryType',
          'id',
          'seaState',
          'sender',
          'site',
          'siteName',
          'startedAt',
          'team',
          'utcOffsetMinutes',
        ]);
        expect(Object.keys(summary.site).sort()).toEqual([
          'latitude',
          'locality',
          'longitude',
          'name',
          'region',
        ]);
        expect(summary.team).toEqual((await shares.prefill(recipient.id, summary.id)).team);
      }
      expect(first).toMatchObject({
        siteName: 'Revellata',
        site: { name: 'Revellata', locality: 'Calvi', region: 'Corse', latitude: 42.58 },
        entryType: 'BOAT',
        seaState: 'SLIGHT',
        diveCenter: 'Calvi Plongée',
        team: [
          { diverId: sender.id, firstName: 'Marine', lastName: 'Rousseau' },
          { diverId: common.id, firstName: 'Thao', lastName: 'Nguyen' },
        ],
      });
      expect(latest).toMatchObject({
        sender: { firstName: 'Élise', lastName: 'Marchand' },
        site: { name: 'Grand Congloué', locality: 'Riou', region: 'Marseille' },
        team: [{ diverId: other.id, firstName: 'Élise', lastName: 'Marchand' }],
      });
      const text = JSON.stringify(list);
      for (const secret of [
        'secret health notes',
        '41.5',
        'Mérou',
        'Contactname',
        'Private',
        'Thirdparty',
        'Zed',
        'SUNNY',
        'tombant',
      ]) {
        expect(text).not.toContain(secret);
      }
    });

    it('serves the event, the site and the filtered team only (a white list of fields)', async () => {
      const recipient = await fixtures.diver({ firstName: 'Lucas', lastName: 'Bernard' });
      const common = await fixtures.diver({ firstName: 'Thao', lastName: 'Nguyen' });
      const stranger = await fixtures.diver({ firstName: 'Zed', lastName: 'Unknown' });
      const { sender, site, contacts } = await senderWithTeam([recipient, common, stranger]);
      for (const diver of [recipient, common, stranger]) {
        await fixtures.connection(sender.id, diver.id);
      }
      await fixtures.connection(recipient.id, common.id);
      const unlinked = await fixtures.buddy(sender.id, { lastName: 'Thirdparty' });
      const source = await record(sender.id, site.id, [...contacts, unlinked]);
      const share = await shareOf(source.event.id, recipient.id);

      const prefill = await shares.prefill(recipient.id, share.id);

      expect(Object.keys(prefill).sort()).toEqual(['event', 'sender', 'site', 'team']);
      expect(Object.keys(prefill.sender).sort()).toEqual(['avatarUrl', 'firstName', 'lastName']);
      expect(Object.keys(prefill.event).sort()).toEqual([
        'airTemperatureC',
        'currentStrength',
        'diveCenter',
        'entryType',
        'seaState',
        'startedAt',
        'timeOfDay',
        'utcOffsetMinutes',
        'weather',
      ]);
      expect(Object.keys(prefill.site).sort()).toEqual([
        'area',
        'latitude',
        'locality',
        'longitude',
        'name',
        'region',
        'type',
      ]);
      for (const teamMember of prefill.team) {
        expect(Object.keys(teamMember).sort()).toEqual(['diverId', 'firstName', 'lastName']);
      }
      expect(prefill).toMatchObject({
        sender: { firstName: 'Marine', lastName: 'Rousseau' },
        event: { weather: 'SUNNY', airTemperatureC: 24.5, diveCenter: 'Calvi Plongée' },
        site: {
          name: 'Revellata',
          locality: 'Calvi',
          latitude: 42.58,
          longitude: 8.725,
          type: 'tombant',
        },
        team: [
          { diverId: sender.id, firstName: 'Marine', lastName: 'Rousseau' },
          { diverId: common.id, firstName: 'Thao', lastName: 'Nguyen' },
        ],
      });
      const text = JSON.stringify(prefill);
      for (const secret of [
        'secret health notes',
        '41.5',
        'Mérou',
        'Contactname',
        'Thirdparty',
        'Zed',
      ]) {
        expect(text).not.toContain(secret);
      }
    });

    it('answers the same 404 for an unknown proposal and another diver’s', async () => {
      const { share } = await proposal();
      const other = await fixtures.diver();

      const foreign = shares.prefill(other.id, share.id);
      const unknown = shares.prefill(other.id, randomUUID());

      await expect(foreign).rejects.toThrow(NotFoundException);
      await expect(unknown).rejects.toThrow(NotFoundException);
    });
  });

  describe('decline (POST /api/shares/:id/decline)', () => {
    it('declines once, then again without change; 404 for another diver; 409 once accepted', async () => {
      const { recipient, share } = await proposal();
      const other = await fixtures.diver();

      await shares.decline(recipient.id, share.id);
      const declined = await dataSource.manager.findOneByOrFail(DiveShare, { id: share.id });
      await shares.decline(recipient.id, share.id);

      expect(declined).toMatchObject({
        status: 'declined',
        respondedAt: expect.any(Date) as unknown,
      });
      expect(await dataSource.manager.findOneByOrFail(DiveShare, { id: share.id })).toEqual(
        declined,
      );
      await expect(shares.decline(other.id, share.id)).rejects.toThrow(NotFoundException);
      await expect(shares.decline(other.id, randomUUID())).rejects.toThrow(NotFoundException);

      const accepted = await proposal();
      await writes.create(
        asDiverId(accepted.recipient.id),
        acceptance(accepted.share, accepted.sender.id),
      );
      await expect(shares.decline(accepted.recipient.id, accepted.share.id)).rejects.toThrow(
        ShareUnavailableError,
      );
    });
  });

  describe('acceptance (POST /api/dives with fromShareId)', () => {
    it('records the recipient’s own dive, accepts the proposal and proposes nothing back', async () => {
      const { sender, recipient, share, source } = await proposal();
      const request = acceptance(share, sender.id);

      const { outcome } = await writes.create(asDiverId(recipient.id), request);

      expect(outcome).toBe('created');
      expect(await dataSource.manager.findOneByOrFail(DiveShare, { id: share.id })).toMatchObject({
        status: 'accepted',
        resultEventId: request.event.id,
        respondedAt: expect.any(Date) as unknown,
      });
      // The sender is in the recipient's team, linked, but already has the dive.
      expect(await sharesOf(request.event.id)).toEqual([]);
      expect(await sharesOf(source.event.id)).toEqual([
        { recipient_id: recipient.id, status: 'accepted' },
      ]);
      const detail = await diveLog.findOne(asDiverId(recipient.id), request.event.id);
      expect(detail.sharedBy).toEqual({ firstName: 'Marine', lastName: 'Rousseau' });
      expect(detail.depthMaxM).toBe(32.5);
      await expect(shares.list(recipient.id)).resolves.toEqual({ shares: [] });
    });

    it('creates the site with the details of the proposal, shown on the dashboard map', async () => {
      const { sender, recipient, share } = await proposal();
      const request = acceptance(share, sender.id);

      await writes.create(asDiverId(recipient.id), request);

      expect(
        await dataSource.manager.findOneByOrFail(DiveSite, { id: request.site.id }),
      ).toMatchObject({
        ownerId: recipient.id,
        name: 'Revellata',
        locality: 'Calvi',
        region: 'Corse',
        area: 'Méditerranée',
        latitude: 42.58,
        longitude: 8.725,
        type: 'tombant',
        createdVia: 'quick',
      });
      const dashboard = await new DashboardService(dataSource).getDashboard(
        asDiverId(recipient.id),
      );
      expect(dashboard.sites).toEqual([
        expect.objectContaining({
          name: 'Revellata',
          region: 'Corse',
          latitude: 42.58,
          longitude: 8.725,
        }),
      ]);
    });

    it('answers a replayed acceptance like D29 (200), the proposal unchanged', async () => {
      const { sender, recipient, share } = await proposal();
      const request = acceptance(share, sender.id);
      await writes.create(asDiverId(recipient.id), request);
      const accepted = await dataSource.manager.findOneByOrFail(DiveShare, { id: share.id });

      const replay = await writes.create(asDiverId(recipient.id), request);

      expect(replay.outcome).toBe('replayed');
      expect(await dataSource.manager.findOneByOrFail(DiveShare, { id: share.id })).toEqual(
        accepted,
      );
    });

    it('refuses (409 share-unavailable) an unknown, foreign, declined or deleted proposal, or one accepted into another dive, writing nothing', async () => {
      const declined = await proposal();
      await shares.decline(declined.recipient.id, declined.share.id);
      const deleted = await proposal();
      await dives.deleteDive(deleted.sender.id, deleted.source.event.id);
      const taken = await proposal();
      await writes.create(asDiverId(taken.recipient.id), acceptance(taken.share, taken.sender.id));
      const foreign = await proposal();
      const stranger = await fixtures.diver();
      const events = await count('dive_events');

      const cases: [Member, DiveWriteRequest][] = [
        [declined.recipient, acceptance(declined.share, declined.sender.id)],
        [deleted.recipient, acceptance(deleted.share, deleted.sender.id)],
        [taken.recipient, acceptance(taken.share, taken.sender.id)],
        [stranger, { ...acceptance(foreign.share, foreign.sender.id), buddies: [] }],
        [
          stranger,
          {
            ...acceptance(foreign.share, foreign.sender.id),
            buddies: [],
            fromShareId: randomUUID(),
          },
        ],
      ];
      for (const [diver, request] of cases) {
        await expect(writes.create(asDiverId(diver.id), request)).rejects.toThrow(
          ShareUnavailableError,
        );
      }
      expect(await count('dive_events')).toBe(events);
      expect(
        await dataSource.manager.findOneByOrFail(DiveShare, { id: foreign.share.id }),
      ).toMatchObject({
        status: 'pending',
      });
    });

    it('leaves the proposal pending when the write fails (one transaction)', async () => {
      const { sender, recipient, share } = await proposal();
      const request = acceptance(share, sender.id);
      const failing = {
        ...request,
        buddies: request.buddies.map((buddy) => ({ ...buddy, levelCode: 'N9' })),
      };

      await expect(writes.create(asDiverId(recipient.id), failing)).rejects.toThrow(
        InvalidReferenceError,
      );

      expect(await dataSource.manager.findOneByOrFail(DiveShare, { id: share.id })).toMatchObject({
        status: 'pending',
        resultEventId: null,
        respondedAt: null,
      });
    });

    it('accepts a proposal once when two dives try at the same time', async () => {
      const { sender, recipient, share } = await proposal();

      const results = await Promise.allSettled([
        writes.create(asDiverId(recipient.id), acceptance(share, sender.id)),
        writes.create(asDiverId(recipient.id), acceptance(share, sender.id)),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.filter((result) => result.status === 'rejected');
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(ShareUnavailableError);
      expect(await count('dive_events')).toBe(2);
    });

    it('serialises the same acceptance sent twice at once: one created, one replayed', async () => {
      const { sender, recipient, share } = await proposal();
      const request = acceptance(share, sender.id);

      const outcomes = await Promise.all([
        writes.create(asDiverId(recipient.id), request),
        writes.create(asDiverId(recipient.id), request),
      ]);

      expect(outcomes.map(({ outcome }) => outcome).sort()).toEqual(['created', 'replayed']);
    });
  });

  describe('the one rule of a link (RG-45), on every path', () => {
    async function pair(status: 'accepted' | 'pending' | 'none', blocked = false) {
      const [owner, other] = [await fixtures.diver(), await fixtures.diver()];
      if (status !== 'none') {
        await fixtures.connection(owner.id, other.id, status);
      }
      if (blocked) {
        await fixtures.block(other.id, owner.id);
      }
      return { owner, other };
    }

    const refused = [
      ['without a connection', 'none', false],
      ['with a pending connection', 'pending', false],
      ['with a block', 'accepted', true],
    ] as const;

    it.each(refused)('PUT /api/buddies/:id/link: refused %s', async (_case, status, blocked) => {
      const { owner, other } = await pair(status, blocked);
      const contact = await fixtures.buddy(owner.id);

      await expect(connections.link(owner.id, contact.id, other.id)).rejects.toThrow(
        InvalidReferenceError,
      );
    });

    it.each(refused)(
      'POST /api/connections/:diverId/contact: refused %s',
      async (_case, status, blocked) => {
        const { owner, other } = await pair(status, blocked);

        await expect(
          connections.createContact(owner.id, other.id, { firstName: 'A', lastName: 'B' }),
        ).rejects.toThrow(NotFoundException);
      },
    );

    it.each(refused)(
      'POST /api/dives (new contact): refused %s, nothing written',
      async (_case, status, blocked) => {
        const { owner, other } = await pair(status, blocked);
        const site = await fixtures.site(owner.id);
        const request = diveWriteRequest({
          event: { siteId: site.id },
          buddies: [
            {
              id: randomUUID(),
              firstName: 'A',
              lastName: 'B',
              levelCode: null,
              isNew: true,
              linkedDiverId: other.id,
            },
          ],
        });

        await expect(writes.create(asDiverId(owner.id), request)).rejects.toThrow(
          InvalidReferenceError,
        );
        expect(await count('dive_events')).toBe(0);
      },
    );

    it.each(refused)(
      'BuddiesService.upsert (sync channel): refused %s',
      async (_case, status, blocked) => {
        const { owner, other } = await pair(status, blocked);

        await expect(
          buddies.upsert(owner.id, buddyWrite({ linkedDiverId: other.id })),
        ).rejects.toThrow(InvalidReferenceError);
      },
    );

    it('links a new contact of a dive to an accepted connection; a second one conflicts (409)', async () => {
      const { owner, other } = await pair('accepted');
      const site = await fixtures.site(owner.id);
      const linked = (): DiveWriteBuddy => ({
        id: randomUUID(),
        firstName: 'A',
        lastName: 'B',
        levelCode: null,
        isNew: true,
        linkedDiverId: other.id,
      });
      const first = diveWriteRequest({ event: { siteId: site.id }, buddies: [linked()] });

      await writes.create(asDiverId(owner.id), first);

      expect(
        await dataSource.manager.findOneByOrFail(Buddy, { id: first.buddies[0]?.id ?? '' }),
      ).toMatchObject({ linkedDiverId: other.id });
      await expect(
        writes.create(
          asDiverId(owner.id),
          diveWriteRequest({ event: { siteId: site.id }, buddies: [linked()] }),
        ),
      ).rejects.toThrow(BuddyLinkConflictError);
    });

    it('the sync channel keeps a stored link when it does not send one, and may unlink', async () => {
      const { owner, other } = await pair('accepted');
      const contact = await fixtures.buddy(owner.id, { linkedDiverId: other.id });

      const kept = await buddies.upsert(
        owner.id,
        buddyWrite({
          id: contact.id,
          lastName: 'Renamed',
          baseUpdatedAt: await fixtures.updatedAt(Buddy, contact.id),
        }),
      );
      const unlinked = await buddies.upsert(
        owner.id,
        buddyWrite({
          id: contact.id,
          linkedDiverId: null,
          baseUpdatedAt: syncInstantAt(new Date()),
        }),
      );

      expect(kept.current.linkedDiverId).toBe(other.id);
      expect(unlinked.current.linkedDiverId).toBeNull();
    });
  });

  describe('break, block and deleted accounts (RG-47, RG-55)', () => {
    it('breaking the connection withdraws the pending proposals both ways, keeps the accepted ones', async () => {
      const { sender, recipient, source } = await proposal();
      const accepted = await proposal();
      await writes.create(
        asDiverId(accepted.recipient.id),
        acceptance(accepted.share, accepted.sender.id),
      );

      await connections.remove(recipient.id, sender.id);
      await blocks.block(accepted.recipient.id, accepted.sender.id);

      expect(await sharesOf(source.event.id)).toEqual([]);
      expect(await sharesOf(accepted.source.event.id)).toEqual([
        { recipient_id: accepted.recipient.id, status: 'accepted' },
      ]);
    });

    it('deleting the sender’s account erases the proposals; the recipient’s dive stays, without provenance', async () => {
      const { sender, recipient, share } = await proposal();
      const request = acceptance(share, sender.id);
      await writes.create(asDiverId(recipient.id), request);

      await dataSource.manager.delete(Diver, { id: sender.id });

      expect(await count('dive_shares')).toBe(0);
      const detail = await diveLog.findOne(asDiverId(recipient.id), request.event.id);
      expect(detail.sharedBy).toBeNull();
    });

    it('deleting the recipient’s account erases the proposals it received; the sender’s dive stays', async () => {
      const { sender, recipient, source } = await proposal();

      await dataSource.manager.delete(Diver, { id: recipient.id });

      expect(await count('dive_shares')).toBe(0);
      await expect(diveLog.findOne(asDiverId(sender.id), source.event.id)).resolves.toBeDefined();
    });
  });

  describe('migration AddDiveShares', () => {
    afterEach(async () => {
      await dataSource.runMigrations({ transaction: 'each' });
    });

    async function lastMigrationName(): Promise<string | undefined> {
      const [row] = await selectRows<{ name: string }>(
        dataSource,
        'SELECT name FROM migrations ORDER BY id DESC LIMIT 1',
      );
      return row?.name;
    }

    it('reverts, dropping the proposals, then migrates again', async () => {
      await proposal();

      // The later migrations first (AddMobileSessionAudience), then AddDiveShares.
      while ((await lastMigrationName()) !== 'AddDiveShares1796164402126') {
        await dataSource.undoLastMigration({ transaction: 'all' });
      }
      await dataSource.undoLastMigration({ transaction: 'all' });

      expect(
        await selectRows(
          dataSource,
          "SELECT 1 FROM information_schema.tables WHERE table_name = 'dive_shares'",
        ),
      ).toEqual([]);
      await dataSource.runMigrations({ transaction: 'each' });
      expect(await count('dive_shares')).toBe(0);
    });
  });
});
