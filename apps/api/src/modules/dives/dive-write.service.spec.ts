import type {
  DiveWriteBuddy,
  DiveWriteRequest,
  DiveWriteResponse,
  SyncDiveWrite,
} from '@e-deep/shared';
import { NotFoundException } from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';
import { asDiverId } from '../../common/auth/diver-id';
import { diveWriteRequest } from '../../../test/support/dive-write-request';
import { IdentifierConflictError, InvalidReferenceError } from '../../common/errors/domain-errors';
import { Buddy } from '../buddies/buddy.entity';
import type { BuddiesService } from '../buddies/buddies.service';
import { CertificationLevel } from '../certification-levels/certification-level.entity';
import { DiveSite } from '../dive-sites/dive-site.entity';
import type { DiveSitesService } from '../dive-sites/dive-sites.service';
import type { DiveEvent } from './dive-event.entity';
import { diveNotFound, type DiveLogService } from './dive-log.service';
import type { DiveParticipation } from './dive-participation.entity';
import { toDiveWrite } from './dive-write.mapper';
import { DiveWriteService } from './dive-write.service';
import type { Dive, DiveLookup, DiveWrite } from './dive.types';
import type { DivesService } from './dives.service';

const DIVER_ID = asDiverId('01900000-0000-7000-8000-000000000001');
const OTHER_DIVER_ID = '01900000-0000-7000-8000-000000000002';
const BUDDY_ID = '01900000-0000-7000-8000-0000000000b1';
const MERGED_SITE_ID = '01900000-0000-7000-8000-0000000000c1';
const TARGET_SITE_ID = '01900000-0000-7000-8000-0000000000c2';
const N3_ID = 'level-n3';
const N2_ID = 'level-n2';
/** Code of each fake level id (agency FFESSM). */
const LEVEL_CODES: Readonly<Record<string, string | null>> = { [N3_ID]: 'N3', [N2_ID]: 'N2' };
const SAVED: DiveWriteResponse = { id: 'dive', number: 12, updatedAt: '2026-11-18T10:00:00.000Z' };

/** What the fake `uuidv7()` draws (D-45). */
const DRAWN_V7 = '01900000-0000-7000-8000-0000000000d1';

/** Rows the fake manager finds, by entity. */
interface StoredRows {
  sites?: Partial<DiveSite>[];
  buddies?: Partial<Buddy>[];
  /** Buddies as read under lock, when they changed since the unlocked read. */
  lockedBuddies?: Partial<Buddy>[] | undefined;
}

function setup(lookup: DiveLookup, rows: StoredRows = {}) {
  const findBy = (entity: unknown, where: Record<string, unknown>, locked = false): unknown => {
    const matches = (row: Record<string, unknown>) =>
      Object.entries(where).every(([key, value]) => row[key] === value);
    if (entity === DiveSite) return rows.sites?.find(matches) ?? null;
    if (entity === Buddy) {
      return ((locked ? rows.lockedBuddies : undefined) ?? rows.buddies)?.find(matches) ?? null;
    }
    if (entity === CertificationLevel) {
      return where['agency'] === 'FFESSM' && where['code'] === 'N3' ? { id: N3_ID } : null;
    }
    throw new Error('Unexpected entity');
  };
  /** The current level of the diver's contacts, as `hasBuddyLevelsIn` reads it. */
  const buddyLevels = ([ownerId, ids]: unknown[]): unknown[] =>
    (rows.buddies ?? [])
      .filter((row) => row.ownerId === ownerId && (ids as string[]).includes(row.id ?? ''))
      .map(({ id, certificationLevelId }) => {
        const code = LEVEL_CODES[certificationLevelId ?? ''] ?? null;
        return { id, agency: code === null ? null : 'FFESSM', code };
      });
  const manager = {
    // The raw reads of the service: the id drawn by PostgreSQL, the contacts' current levels.
    query: jest.fn((sql: string, parameters: unknown[] = []) =>
      Promise.resolve(
        sql.includes('uuidv7()')
          ? [{ id: DRAWN_V7 }]
          : sql.includes('certification_levels')
            ? buddyLevels(parameters)
            : [],
      ),
    ),
    findOneBy: jest.fn((entity: unknown, where: Record<string, unknown>) =>
      Promise.resolve(findBy(entity, where)),
    ),
    findOne: jest.fn(
      (entity: unknown, { where, lock }: { where: Record<string, unknown>; lock?: unknown }) =>
        Promise.resolve(findBy(entity, where, lock !== undefined)),
    ),
    existsBy: jest.fn((entity: unknown, where: Record<string, unknown>) =>
      Promise.resolve(findBy(entity, where) !== null),
    ),
  };
  const dataSource = {
    transaction: (run: (m: EntityManager) => Promise<unknown>) =>
      run(manager as unknown as EntityManager),
  };
  const dives = {
    findDiveForWriteIn: jest.fn().mockResolvedValue(lookup),
    upsertDiveIn: jest.fn().mockResolvedValue({ status: 'applied' }),
    deleteDive: jest.fn().mockResolvedValue(true),
    readDiveUpdatedAtIn: jest.fn().mockResolvedValue(null),
    readSyncedDiveIn: jest.fn().mockResolvedValue(null),
  };
  const sites = { upsertIn: jest.fn().mockResolvedValue({ status: 'applied' }) };
  const buddies = { upsertIn: jest.fn().mockResolvedValue({ status: 'applied' }) };
  const diveLog = { numberOfIn: jest.fn().mockResolvedValue(SAVED) };
  const service = new DiveWriteService(
    dataSource as unknown as DataSource,
    dives as unknown as DivesService,
    sites as unknown as DiveSitesService,
    buddies as unknown as BuddiesService,
    diveLog as unknown as DiveLogService,
  );
  return { service, manager, dives, sites, buddies, diveLog };
}

function writtenDive(dives: { upsertDiveIn: jest.Mock }): DiveWrite {
  const [call] = dives.upsertDiveIn.mock.calls as [EntityManager, string, DiveWrite][];
  if (call === undefined) {
    throw new Error('No dive written');
  }
  expect(call[1]).toBe(DIVER_ID);
  return call[2];
}

/** The stored dive written from `request`, live unless `deletedAt` is given. */
function stored(request: DiveWriteRequest, deletedAt: Date | null = null): Dive {
  const write = toDiveWrite(request, { id: 'participation-1', certificationLevelId: 'level-n2' });
  return {
    event: { ...write.event, creatorId: DIVER_ID, deletedAt } as unknown as DiveEvent,
    participation: { ...write.participation, deletedAt } as unknown as DiveParticipation,
    buddyIds: write.buddyIds,
    observations: write.observations,
  };
}

function buddy(values: Partial<DiveWriteBuddy> = {}): DiveWriteBuddy {
  return {
    id: BUDDY_ID,
    firstName: 'Lucas',
    lastName: 'Bernard',
    levelCode: null,
    isNew: false,
    ...values,
  };
}

describe('DiveWriteService', () => {
  describe('create', () => {
    it('creates the new site (quick) and buddies, then the dive, and answers its number', async () => {
      const { service, manager, dives, sites, buddies, diveLog } = setup({ status: 'absent' });
      const request = diveWriteRequest({
        site: { name: 'Tombant des Américains', isNew: true },
        buddies: [buddy({ isNew: true, levelCode: 'N3' })],
      });

      const creation = await service.create(DIVER_ID, request);

      expect(creation).toEqual({ outcome: 'created', saved: SAVED });
      expect(sites.upsertIn).toHaveBeenCalledWith(expect.anything(), DIVER_ID, {
        id: request.site.id,
        name: 'Tombant des Américains',
        locality: null,
        region: null,
        area: null,
        latitude: null,
        longitude: null,
        type: null,
        depthMinM: null,
        depthMaxM: null,
        accessNotes: null,
        createdVia: 'quick',
        baseUpdatedAt: null,
        deleted: false,
      });
      expect(buddies.upsertIn).toHaveBeenCalledWith(expect.anything(), DIVER_ID, {
        id: BUDDY_ID,
        firstName: 'Lucas',
        lastName: 'Bernard',
        linkedDiverId: null,
        certificationLevelId: N3_ID,
        baseUpdatedAt: null,
        deleted: false,
      });
      const write = writtenDive(dives);
      expect(write.event.id).toBe(request.event.id);
      // Drawn by PostgreSQL in v7, within the transaction (D-45).
      expect(write.participation.id).toBe(DRAWN_V7);
      expect(write.participation.certificationLevelId).toBeNull();
      expect(write.buddyIds).toEqual([BUDDY_ID]);
      // Numbered within the transaction: a concurrent deletion cannot turn it into a 404.
      expect(diveLog.numberOfIn).toHaveBeenCalledWith(manager, DIVER_ID, request.event.id);
    });

    it('writes the buddies sorted by id, whatever their order and case', async () => {
      const first = '01900000-0000-7000-8000-0000000000a1';
      const second = '01900000-0000-7000-8000-0000000000B1';
      const third = '01900000-0000-7000-8000-0000000000c1';
      const { service, buddies } = setup({ status: 'absent' });
      const request = diveWriteRequest({
        buddies: [third, second, first].map((id) => buddy({ id, isNew: true })),
      });

      await service.create(DIVER_ID, request);

      const written = (buddies.upsertIn.mock.calls as [unknown, string, { id: string }][]).map(
        ([, , write]) => write.id,
      );
      expect(written).toEqual([first, second, third]);
    });

    it('leaves a site or a buddy already created by the diver as is', async () => {
      const request = diveWriteRequest({
        site: { isNew: true },
        buddies: [buddy({ isNew: true })],
      });
      const { service, sites, buddies, dives } = setup(
        { status: 'absent' },
        {
          sites: [{ id: request.site.id, ownerId: DIVER_ID }],
          buddies: [{ id: BUDDY_ID, ownerId: DIVER_ID }],
        },
      );

      await service.create(DIVER_ID, request);

      expect(sites.upsertIn).not.toHaveBeenCalled();
      expect(buddies.upsertIn).not.toHaveBeenCalled();
      expect(dives.upsertDiveIn).toHaveBeenCalledTimes(1);
    });

    it('writes only the level of a new buddy another offline dive already created', async () => {
      const request = diveWriteRequest({
        buddies: [buddy({ isNew: true, firstName: 'Luke', levelCode: 'N3' })],
      });
      const created = {
        id: BUDDY_ID,
        ownerId: DIVER_ID,
        firstName: 'Lucas',
        lastName: 'Bernard',
        certificationLevelId: null,
        deletedAt: null,
      };
      const { service, buddies } = setup({ status: 'absent' }, { buddies: [created] });

      await service.create(DIVER_ID, request);

      expect(buddies.upsertIn).toHaveBeenCalledTimes(1);
      expect(buddies.upsertIn).toHaveBeenCalledWith(expect.anything(), DIVER_ID, {
        id: BUDDY_ID,
        firstName: 'Lucas',
        lastName: 'Bernard',
        certificationLevelId: N3_ID,
        baseUpdatedAt: null,
        deleted: false,
      });
    });

    it.each(['site', 'buddy'] as const)(
      "refuses to create a %s with another diver's id, like an unknown reference (D-24)",
      async (kind) => {
        const request = diveWriteRequest({
          site: { isNew: kind === 'site' },
          buddies: [buddy({ isNew: true })],
        });
        const foreign = { ownerId: OTHER_DIVER_ID };
        const { service, dives } = setup(
          { status: 'absent' },
          kind === 'site'
            ? { sites: [{ id: request.site.id, ...foreign }] }
            : { buddies: [{ id: BUDDY_ID, ...foreign }] },
        );

        await expect(service.create(DIVER_ID, request)).rejects.toThrow(InvalidReferenceError);
        expect(dives.upsertDiveIn).not.toHaveBeenCalled();
      },
    );

    it('refuses an unknown level code for a new buddy', async () => {
      const { service, dives } = setup({ status: 'absent' });
      const request = diveWriteRequest({ buddies: [buddy({ isNew: true, levelCode: 'PADI' })] });

      await expect(service.create(DIVER_ID, request)).rejects.toThrow(InvalidReferenceError);
      expect(dives.upsertDiveIn).not.toHaveBeenCalled();
    });

    it('answers a replayed creation without writing', async () => {
      const request = diveWriteRequest({
        site: { isNew: true },
        buddies: [buddy({ isNew: true })],
      });
      const { service, manager, dives, sites, buddies, diveLog } = setup({
        status: 'own',
        dive: stored(request),
      });

      expect(await service.create(DIVER_ID, request)).toEqual({
        outcome: 'replayed',
        saved: SAVED,
      });
      expect(diveLog.numberOfIn).toHaveBeenCalledWith(manager, DIVER_ID, request.event.id);
      expect(sites.upsertIn).not.toHaveBeenCalled();
      expect(buddies.upsertIn).not.toHaveBeenCalled();
      expect(dives.upsertDiveIn).not.toHaveBeenCalled();
    });

    describe('a replayed creation and the level of an existing buddy (D-21)', () => {
      const contact = (certificationLevelId: string | null): Partial<Buddy> => ({
        id: BUDDY_ID,
        ownerId: DIVER_ID,
        certificationLevelId,
      });

      it('the level already the contact’s: replayed, nothing written', async () => {
        const request = diveWriteRequest({ buddies: [buddy({ levelCode: 'N3' })] });
        const { service, manager, buddies, dives } = setup(
          { status: 'own', dive: stored(request) },
          { buddies: [contact(N3_ID)] },
        );

        expect((await service.create(DIVER_ID, request)).outcome).toBe('replayed');
        expect(manager.query).toHaveBeenCalledWith(expect.stringContaining('owner_id = $1'), [
          DIVER_ID,
          [BUDDY_ID],
        ]);
        expect(buddies.upsertIn).not.toHaveBeenCalled();
        expect(dives.upsertDiveIn).not.toHaveBeenCalled();
      });

      it.each<[string, Partial<Buddy>[], string]>([
        ['another level', [contact(N2_ID)], 'N3'],
        ['no level', [contact(null)], 'N3'],
        ['an unknown code', [contact(N3_ID)], 'X9'],
        ["another diver's contact", [{ ...contact(N3_ID), ownerId: OTHER_DIVER_ID }], 'N3'],
      ])('%s: identifier-conflict, nothing written', async (_case, contacts, levelCode) => {
        const request = diveWriteRequest({ buddies: [buddy({ levelCode })] });
        const { service, buddies, dives } = setup(
          { status: 'own', dive: stored(request) },
          { buddies: contacts },
        );

        await expect(service.create(DIVER_ID, request)).rejects.toThrow(IdentifierConflictError);
        expect(buddies.upsertIn).not.toHaveBeenCalled();
        expect(dives.upsertDiveIn).not.toHaveBeenCalled();
      });

      it('a buddy sent as new is left out (its creation never rewrites it), and no level is read without a code', async () => {
        const request = diveWriteRequest({
          buddies: [buddy({ isNew: true, levelCode: 'N3' })],
        });
        const { service, manager } = setup(
          { status: 'own', dive: stored(request) },
          { buddies: [contact(N2_ID)] },
        );

        expect((await service.create(DIVER_ID, request)).outcome).toBe('replayed');
        expect(manager.query).not.toHaveBeenCalledWith(
          expect.stringContaining('certification_levels'),
          expect.anything(),
        );
      });
    });

    it('writes a dive on a merged site to its target (RG-36), without recreating the site', async () => {
      const request = diveWriteRequest({ site: { id: MERGED_SITE_ID, isNew: true } });
      const { service, dives, sites } = setup(
        { status: 'absent' },
        { sites: [{ id: MERGED_SITE_ID, ownerId: DIVER_ID, mergedIntoId: TARGET_SITE_ID }] },
      );

      await service.create(DIVER_ID, request);

      expect(sites.upsertIn).not.toHaveBeenCalled();
      expect(writtenDive(dives).event.siteId).toBe(TARGET_SITE_ID);
    });

    it('answers a creation replayed after its site was merged as the same creation', async () => {
      const request = diveWriteRequest({ site: { id: MERGED_SITE_ID } });
      const merged = stored({
        ...request,
        event: { ...request.event, siteId: TARGET_SITE_ID },
        site: { ...request.site, id: TARGET_SITE_ID },
      });
      const { service, dives } = setup(
        { status: 'own', dive: merged },
        { sites: [{ id: MERGED_SITE_ID, ownerId: DIVER_ID, mergedIntoId: TARGET_SITE_ID }] },
      );

      expect(await service.create(DIVER_ID, request)).toEqual({
        outcome: 'replayed',
        saved: SAVED,
      });
      expect(dives.upsertDiveIn).not.toHaveBeenCalled();
    });

    it.each<[string, (request: DiveWriteRequest) => DiveLookup]>([
      [
        'another content',
        (request) => ({
          status: 'own',
          dive: stored({
            ...request,
            participation: { ...request.participation, durationMin: 40 },
          }),
        }),
      ],
      ['a deleted dive', (request) => ({ status: 'own', dive: stored(request, new Date()) })],
      ["another diver's event", () => ({ status: 'foreign' })],
    ])('refuses an id already taken by %s', async (_label, lookupOf) => {
      const request = diveWriteRequest();
      const { service, dives, diveLog } = setup(lookupOf(request));

      await expect(service.create(DIVER_ID, request)).rejects.toThrow(IdentifierConflictError);
      expect(dives.upsertDiveIn).not.toHaveBeenCalled();
      expect(diveLog.numberOfIn).not.toHaveBeenCalled();
    });
  });

  describe('replace', () => {
    it('rewrites the dive under its participation and level snapshot', async () => {
      const request = diveWriteRequest({ baseUpdatedAt: '2026-07-16T07:30:00.000Z' });
      const { service, manager, dives, diveLog } = setup({ status: 'own', dive: stored(request) });

      expect(await service.replace(DIVER_ID, request.event.id, request)).toEqual(SAVED);

      expect(writtenDive(dives).participation).toMatchObject({
        id: 'participation-1',
        certificationLevelId: 'level-n2',
        // Last write wins (D-25): the request's base is not a sync instant, nothing reads it.
        baseUpdatedAt: null,
        deleted: false,
      });
      expect(diveLog.numberOfIn).toHaveBeenCalledWith(manager, DIVER_ID, request.event.id);
    });

    it.each<[string, (request: DiveWriteRequest) => DiveLookup]>([
      ['absent', () => ({ status: 'absent' })],
      ['deleted', (request) => ({ status: 'own', dive: stored(request, new Date()) })],
      ["another diver's", () => ({ status: 'foreign' })],
    ])('answers 404 for a dive %s, without writing', async (_label, lookupOf) => {
      const request = diveWriteRequest({ site: { isNew: true } });
      const { service, dives, sites } = setup(lookupOf(request));

      await expect(service.replace(DIVER_ID, request.event.id, request)).rejects.toThrow(
        NotFoundException,
      );
      expect(sites.upsertIn).not.toHaveBeenCalled();
      expect(dives.upsertDiveIn).not.toHaveBeenCalled();
    });

    it('answers 404 should the write be rejected as a stale restore', async () => {
      const request = diveWriteRequest();
      const { service, dives } = setup({ status: 'own', dive: stored(request) });
      dives.upsertDiveIn.mockResolvedValue({ status: 'rejected' });

      await expect(service.replace(DIVER_ID, request.event.id, request)).rejects.toThrow(
        NotFoundException,
      );
    });

    describe('level of an existing buddy (D-21)', () => {
      const contact = {
        id: BUDDY_ID,
        ownerId: DIVER_ID,
        firstName: 'Lucas',
        lastName: 'Bernard',
        certificationLevelId: null,
        updatedAt: new Date('2026-07-01T00:00:00.000Z'),
        deletedAt: null,
      };

      function replaceWith(
        levelCode: string | null,
        buddies: Partial<Buddy>[] = [contact],
        lockedBuddies?: Partial<Buddy>[],
      ) {
        const request = diveWriteRequest({ buddies: [buddy({ levelCode })] });
        const doubles = setup({ status: 'own', dive: stored(request) }, { buddies, lockedBuddies });
        return {
          ...doubles,
          run: () => doubles.service.replace(DIVER_ID, request.event.id, request),
        };
      }

      function lockedReads(manager: { findOne: jest.Mock }): unknown[] {
        return (manager.findOne.mock.calls as [unknown, { lock?: unknown }][])
          .filter(([entity, { lock }]) => entity === Buddy && lock !== undefined)
          .map(([entity]) => entity);
      }

      it('rewrites the contact sheet with the new level only, read again under lock', async () => {
        const renamed = { ...contact, firstName: 'Luc', updatedAt: new Date('2026-07-02') };
        const { run, buddies, manager } = replaceWith('N3', [contact], [renamed]);

        await run();

        expect(lockedReads(manager)).toHaveLength(1);
        expect(buddies.upsertIn).toHaveBeenCalledWith(expect.anything(), DIVER_ID, {
          id: BUDDY_ID,
          firstName: 'Luc',
          lastName: 'Bernard',
          certificationLevelId: N3_ID,
          // No base: the write copies the row's own deleted state, never a stale restore (D-41).
          baseUpdatedAt: null,
          deleted: false,
        });
      });

      it('neither locks nor writes when the level is unchanged or not given', async () => {
        const unchanged = replaceWith('N3', [{ ...contact, certificationLevelId: N3_ID }]);
        await unchanged.run();
        expect(unchanged.buddies.upsertIn).not.toHaveBeenCalled();
        expect(lockedReads(unchanged.manager)).toEqual([]);

        const notGiven = replaceWith(null);
        await notGiven.run();
        expect(notGiven.buddies.upsertIn).not.toHaveBeenCalled();
        expect(lockedReads(notGiven.manager)).toEqual([]);
      });

      it('writes nothing when the level was set meanwhile, as seen under lock', async () => {
        const { run, buddies } = replaceWith(
          'N3',
          [contact],
          [{ ...contact, certificationLevelId: N3_ID }],
        );

        await run();

        expect(buddies.upsertIn).not.toHaveBeenCalled();
      });

      it('never rewrites a deleted contact: its level is written once, live, after the dive restored it', async () => {
        const deleted = { ...contact, deletedAt: new Date('2026-07-03T00:00:00.000Z') };
        const rows: StoredRows = { buddies: [deleted], lockedBuddies: [deleted] };
        const request = diveWriteRequest({ buddies: [buddy({ levelCode: 'N3' })] });
        const { service, dives, buddies } = setup({ status: 'own', dive: stored(request) }, rows);
        // `restoreParents` (within `upsertDiveIn`) restores the contact of the live dive.
        dives.upsertDiveIn.mockImplementation(() => {
          rows.buddies = [contact];
          rows.lockedBuddies = [contact];
          return Promise.resolve({ status: 'applied' });
        });

        await service.replace(DIVER_ID, request.event.id, request);

        expect(buddies.upsertIn).toHaveBeenCalledTimes(1);
        expect(buddies.upsertIn).toHaveBeenCalledWith(expect.anything(), DIVER_ID, {
          id: BUDDY_ID,
          firstName: 'Lucas',
          lastName: 'Bernard',
          certificationLevelId: N3_ID,
          baseUpdatedAt: null,
          deleted: false,
        });
        const [upsertDiveOrder] = dives.upsertDiveIn.mock.invocationCallOrder;
        const [upsertBuddyOrder] = buddies.upsertIn.mock.invocationCallOrder;
        expect(upsertBuddyOrder).toBeGreaterThan(upsertDiveOrder ?? Infinity);
      });

      it("refuses another diver's buddy or an unknown level", async () => {
        await expect(replaceWith('N3', []).run()).rejects.toThrow(InvalidReferenceError);
        await expect(replaceWith('X9').run()).rejects.toThrow(InvalidReferenceError);
      });
    });
  });

  describe('writeIn, sync mode (D-41, D-12 a, D-45 amended)', () => {
    /** `max(event.updated_at, participation.updated_at)` of the stored dive, at the microsecond. */
    const SERVER = '2026-12-18T10:00:00.000002Z';
    const ONE_MICRO_BEFORE = '2026-12-18T10:00:00.000001Z';
    const ONE_MICRO_AFTER = '2026-12-18T10:00:00.000003Z';
    const WRITTEN = '2026-12-18T10:00:05.000000Z';
    const V7 = (suffix: string) => `01900000-0000-7000-8000-0000000000${suffix}`;
    const V4 = (suffix: string) => `0f8fad5b-d9cb-469f-a165-7086772895${suffix}`;

    /** The request as the push sends it: no `fromShareId`, no `linkedDiverId`, a sync base. */
    function syncWrite(request: DiveWriteRequest, baseUpdatedAt: string | null): SyncDiveWrite {
      const { event, participation, observations, site, buddies } = request;
      return {
        event,
        participation,
        observations,
        site,
        buddies: buddies.map(({ id, firstName, lastName, levelCode, isNew }) => ({
          id,
          firstName,
          lastName,
          levelCode,
          isNew,
        })),
        baseUpdatedAt,
      };
    }

    /** A stored dive of the diver (live unless `deletedAt`), its instant `SERVER`. */
    function syncSetup(request: DiveWriteRequest, deletedAt: Date | null = null) {
      const doubles = setup({ status: 'own', dive: stored(request, deletedAt) });
      doubles.dives.readDiveUpdatedAtIn
        .mockResolvedValueOnce(SERVER)
        .mockResolvedValueOnce(WRITTEN);
      doubles.dives.readSyncedDiveIn.mockResolvedValue({ current: 'dive' });
      return doubles;
    }

    function expectNothingWritten(doubles: ReturnType<typeof setup>): void {
      expect(doubles.sites.upsertIn).not.toHaveBeenCalled();
      expect(doubles.buddies.upsertIn).not.toHaveBeenCalled();
      expect(doubles.dives.upsertDiveIn).not.toHaveBeenCalled();
    }

    const sync = (doubles: ReturnType<typeof setup>, write: SyncDiveWrite) =>
      doubles.service.writeIn(doubles.manager as unknown as EntityManager, DIVER_ID, write, 'sync');

    it.each([
      ['equal to the server instant', SERVER],
      ['later than it', ONE_MICRO_AFTER],
    ])('a live dive and a base %s: written, with the base on both rows', async (_case, base) => {
      const request = diveWriteRequest({ participation: { durationMin: 40 } });
      const doubles = syncSetup(diveWriteRequest({ event: request.event }));

      expect(await sync(doubles, syncWrite(request, base))).toEqual({
        status: 'applied',
        updatedAt: WRITTEN,
      });
      const write = writtenDive(doubles.dives);
      expect(write.participation).toMatchObject({ id: 'participation-1', durationMin: 40 });
      expect(write.event.baseUpdatedAt).toBe(base);
      expect(write.participation.baseUpdatedAt).toBe(base);
    });

    it('a live dive changed since the base (1 µs), another content: rejected conflict with the server state, nothing written', async () => {
      const request = diveWriteRequest({ participation: { notes: 'mine' } });
      const doubles = syncSetup(diveWriteRequest({ participation: { notes: 'theirs' } }));

      expect(await sync(doubles, syncWrite(request, ONE_MICRO_BEFORE))).toEqual({
        status: 'rejected',
        reason: 'conflict',
        current: { current: 'dive' },
      });
      expect(doubles.dives.readSyncedDiveIn).toHaveBeenCalledWith(
        doubles.manager,
        DIVER_ID,
        request.event.id,
      );
      expectNothingWritten(doubles);
    });

    it('a live dive changed since the base, the same content: a replayed update, applied with the server instant, nothing written', async () => {
      const request = diveWriteRequest({
        participation: { durationMin: 40 },
        site: { isNew: true },
        buddies: [buddy({ isNew: true })],
      });
      const doubles = syncSetup(request);

      expect(await sync(doubles, syncWrite(request, ONE_MICRO_BEFORE))).toEqual({
        status: 'applied',
        updatedAt: SERVER,
      });
      expectNothingWritten(doubles);
      expect(doubles.dives.readSyncedDiveIn).not.toHaveBeenCalled();
    });

    it('a live dive and no base: the same content is a replay, nothing written', async () => {
      const request = diveWriteRequest({
        site: { isNew: true },
        buddies: [buddy({ isNew: true })],
      });
      const doubles = syncSetup(request);

      expect(await sync(doubles, syncWrite(request, null))).toEqual({
        status: 'applied',
        updatedAt: SERVER,
      });
      expectNothingWritten(doubles);
    });

    describe('a buddy level as the only difference (D-21)', () => {
      const withLevel = (request: DiveWriteRequest) => ({
        ...request,
        buddies: [buddy({ levelCode: 'N3' })],
      });

      function levelSetup(certificationLevelId: string) {
        const request = diveWriteRequest({ buddies: [buddy()] });
        const doubles = setup(
          { status: 'own', dive: stored(request) },
          { buddies: [{ id: BUDDY_ID, ownerId: DIVER_ID, certificationLevelId, deletedAt: null }] },
        );
        doubles.dives.readDiveUpdatedAtIn
          .mockResolvedValueOnce(SERVER)
          .mockResolvedValueOnce(WRITTEN);
        doubles.dives.readSyncedDiveIn.mockResolvedValue({ current: 'dive' });
        return { request: withLevel(request), doubles };
      }

      it.each([
        ['no base', null],
        ['an older base', ONE_MICRO_BEFORE],
      ])('the level already the contact’s, %s: a replay, nothing written', async (_case, base) => {
        const { request, doubles } = levelSetup(N3_ID);

        expect(await sync(doubles, syncWrite(request, base))).toEqual({
          status: 'applied',
          updatedAt: SERVER,
        });
        expectNothingWritten(doubles);
      });

      it.each([
        ['no base', null],
        ['an older base', ONE_MICRO_BEFORE],
      ])('another level, %s: a conflict, nothing written', async (_case, base) => {
        const { request, doubles } = levelSetup(N2_ID);

        expect(await sync(doubles, syncWrite(request, base))).toEqual({
          status: 'rejected',
          reason: 'conflict',
          current: { current: 'dive' },
        });
        expectNothingWritten(doubles);
      });

      it('another level and an up-to-date base: written, the contact getting the level', async () => {
        const { request, doubles } = levelSetup(N2_ID);

        expect(await sync(doubles, syncWrite(request, SERVER))).toEqual({
          status: 'applied',
          updatedAt: WRITTEN,
        });
        expect(doubles.buddies.upsertIn).toHaveBeenCalledWith(
          expect.anything(),
          DIVER_ID,
          expect.objectContaining({ id: BUDDY_ID, certificationLevelId: N3_ID }),
        );
        expect(doubles.manager.query).not.toHaveBeenCalledWith(
          expect.stringContaining('certification_levels'),
          expect.anything(),
        );
      });
    });

    it('a live dive and no base: another content is a conflict', async () => {
      const request = diveWriteRequest();
      const doubles = syncSetup(request);
      const other = { ...request, participation: { ...request.participation, notes: 'other' } };

      expect(await sync(doubles, syncWrite(other, null))).toMatchObject({
        status: 'rejected',
        reason: 'conflict',
      });
      expectNothingWritten(doubles);
    });

    it.each([
      ['no base', null],
      ['a base older than the deletion', ONE_MICRO_BEFORE],
    ])(
      'a deleted dive and %s, its content identical: rejected stale-restore (a tombstone is never a replay), nothing written',
      async (_case, base) => {
        const request = diveWriteRequest({ site: { isNew: true } });
        const doubles = syncSetup(request, new Date('2026-12-18T10:00:00.000Z'));

        expect(await sync(doubles, syncWrite(request, base))).toEqual({
          status: 'rejected',
          reason: 'stale-restore',
          current: { current: 'dive' },
        });
        expectNothingWritten(doubles);
      },
    );

    it('a deleted dive and a base that saw the deletion: restored, its base on both rows', async () => {
      const request = diveWriteRequest();
      const doubles = syncSetup(request, new Date('2026-12-18T10:00:00.000Z'));

      expect(await sync(doubles, syncWrite(request, SERVER))).toEqual({
        status: 'applied',
        updatedAt: WRITTEN,
      });
      expect(writtenDive(doubles.dives).event).toMatchObject({
        baseUpdatedAt: SERVER,
        deleted: false,
      });
    });

    it("another diver's event: identifier-conflict, nothing written", async () => {
      const doubles = setup({ status: 'foreign' });

      await expect(sync(doubles, syncWrite(diveWriteRequest(), null))).rejects.toThrow(
        IdentifierConflictError,
      );
      expectNothingWritten(doubles);
    });

    describe('a creation', () => {
      function creation(eventId: string, siteId: string, buddyId: string): DiveWriteRequest {
        return diveWriteRequest({
          event: { id: eventId, siteId },
          site: { id: siteId, isNew: true },
          buddies: [buddy({ id: buddyId, isNew: true })],
        });
      }

      it('UUIDv7 ids: written, the new buddy never linked (D85)', async () => {
        const doubles = setup({ status: 'absent' });
        doubles.dives.readDiveUpdatedAtIn.mockResolvedValue(WRITTEN);
        const request = creation(V7('e1'), V7('a1'), V7('b1'));
        const write = syncWrite(request, null);
        // A link the DTO refuses, should it reach the service all the same.
        const linked = {
          ...write,
          buddies: write.buddies.map((member) => ({ ...member, linkedDiverId: OTHER_DIVER_ID })),
        };

        expect(await sync(doubles, linked)).toEqual({ status: 'applied', updatedAt: WRITTEN });
        expect(doubles.buddies.upsertIn).toHaveBeenCalledWith(
          expect.anything(),
          DIVER_ID,
          expect.objectContaining({ id: V7('b1'), linkedDiverId: null }),
        );
        expect(writtenDive(doubles.dives).event.baseUpdatedAt).toBeNull();
      });

      it('ids the client creates that are not UUIDv7: invalid, keyed by their path, nothing written', async () => {
        const doubles = setup({ status: 'absent' });

        expect(
          await sync(doubles, syncWrite(creation(V4('e1'), V4('a1'), V4('b1')), null)),
        ).toEqual({
          status: 'invalid',
          fieldErrors: {
            'event.id': ['uuid-v7'],
            'site.id': ['uuid-v7'],
            'buddies.0.id': ['uuid-v7'],
          },
        });
        expectNothingWritten(doubles);
      });

      it('a site or a buddy the server already knows keeps its version', async () => {
        const doubles = setup(
          { status: 'absent' },
          {
            sites: [{ id: V4('a1'), ownerId: DIVER_ID, mergedIntoId: null }],
            buddies: [{ id: V4('b1'), ownerId: DIVER_ID }],
          },
        );
        doubles.dives.readDiveUpdatedAtIn.mockResolvedValue(WRITTEN);

        expect(
          await sync(doubles, syncWrite(creation(V7('e1'), V4('a1'), V4('b1')), null)),
        ).toEqual({ status: 'applied', updatedAt: WRITTEN });
      });

      it('an update keeps the version of the event id', async () => {
        const request = diveWriteRequest({ event: { id: V4('e1') } });
        const doubles = syncSetup(request);

        expect(await sync(doubles, syncWrite(request, SERVER))).toMatchObject({
          status: 'applied',
        });
      });
    });
  });

  describe('delete', () => {
    const DIVE_ID = '01900000-0000-7000-8000-0000000000aa';

    it("deletes the diver's dive, the diver taken from the caller", async () => {
      const { service, dives } = setup({ status: 'absent' });

      await expect(service.delete(DIVER_ID, DIVE_ID)).resolves.toBeUndefined();
      expect(dives.deleteDive).toHaveBeenCalledWith(DIVER_ID, DIVE_ID);
    });

    it('answers the generic 404 of the detail when the dive is not one of the diver', async () => {
      const { service, dives } = setup({ status: 'absent' });
      dives.deleteDive.mockResolvedValue(false);

      const failure = service.delete(DIVER_ID, DIVE_ID);

      await expect(failure).rejects.toThrow(NotFoundException);
      await expect(failure).rejects.toEqual(diveNotFound());
    });
  });
});
