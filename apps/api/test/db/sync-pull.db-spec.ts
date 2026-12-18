// First: the environment of `AppModule` (see the file).
import { resetDatabaseBeforeBoot, restoreEnvironment } from './support/app-environment';
import { randomUUID } from 'node:crypto';
import type {
  SyncEventRecord,
  SyncParticipationRecord,
  SyncPullResponse,
  SyncTombstone,
} from '@e-deep/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource, type EntityTarget, type ObjectLiteral } from 'typeorm';
import { AppModule } from '../../src/app.module';
import {
  syncInstantFromMicros,
  syncInstantMicros,
  type SyncInstant,
} from '../../src/common/sync/sync-instant';
import { syncInstantSql } from '../../src/common/database/sync-instant-sql';
import { configureApp } from '../../src/configure-app';
import { SessionService } from '../../src/modules/auth/session.service';
import { Buddy } from '../../src/modules/buddies/buddy.entity';
import { DiveSitesService } from '../../src/modules/dive-sites/dive-sites.service';
import { CertificationLevel } from '../../src/modules/certification-levels/certification-level.entity';
import { DiveSite } from '../../src/modules/dive-sites/dive-site.entity';
import { DiveEvent } from '../../src/modules/dives/dive-event.entity';
import { DiveParticipation } from '../../src/modules/dives/dive-participation.entity';
import { PurgeService } from '../../src/modules/dives/purge.service';
import {
  decodeSyncCursor,
  encodeSyncCursor,
  type SyncPullCursor,
} from '../../src/modules/sync/sync-cursor';
import { SyncThrottle } from '../../src/modules/sync/sync-throttle';
import { Fixtures, syncInstantAt, type FixtureDiver } from './support/fixtures';
import { selectRows } from './support/sql';
import { resetDatabase } from './support/test-database';

// The sync pull end to end (D-40, plan mobile-foundations §7.1 and §7.2): the whole `AppModule` on
// the `_test` database, real mobile sessions (Bearer) and web ones for the online writes. Each test
// works on divers of its own (every read is scoped by the diver). Instants are compared at the
// microsecond, as served. The rate limit is widened (its own e2e and unit tests cover it).

const DAY_MS = 86_400_000;
const WINDOW_MICROS = 5_000_000n;
/** Planted in health fields: a tombstone must never carry it. */
const HEALTH_MARKER = 'zq-health-marker';

type Row = { readonly id: string };
type AnyEvent = SyncEventRecord | SyncTombstone;
type AnyParticipation = SyncParticipationRecord | SyncTombstone;

/** A diver with a live mobile session (Bearer) and a web one (cookie). */
interface Device {
  readonly diver: FixtureDiver;
  readonly bearer: string;
  readonly cookie: string;
}

const idsOf = (rows: readonly Row[]): string[] => rows.map((row) => row.id);

/** Every id served by `pages`, per table, in order. */
function servedIds(pages: readonly SyncPullResponse[]) {
  return {
    sites: pages.flatMap((page) => idsOf(page.sites)),
    buddies: pages.flatMap((page) => idsOf(page.buddies)),
    events: pages.flatMap((page) => idsOf(page.events)),
    participations: pages.flatMap((page) => idsOf(page.participations)),
  };
}

function isLiveEvent(event: AnyEvent): event is SyncEventRecord {
  return event.deletedAt === null;
}

function isLiveParticipation(row: AnyParticipation): row is SyncParticipationRecord {
  return row.deletedAt === null;
}

function cursorOf(page: SyncPullResponse): SyncPullCursor {
  const cursor = decodeSyncCursor(page.nextCursor);
  if (cursor === null) {
    throw new Error('Undecodable cursor');
  }
  return cursor;
}

function find<T extends Row>(rows: readonly T[], id: string): T {
  const row = rows.find((candidate) => candidate.id === id);
  if (row === undefined) {
    throw new Error('Row not served');
  }
  return row;
}

/**
 * D-03 / §7.2-7: no row arrives before the rows it references. A live event's site, a live
 * participation's event and buddies must have been served on the same page or an earlier one
 * (`known`: rows the client already had before these pages).
 */
function expectReferencesFirst(pages: readonly SyncPullResponse[], known: readonly string[] = []) {
  const seen = new Set(known);
  for (const page of pages) {
    for (const row of [...page.sites, ...page.buddies]) {
      seen.add(row.id);
    }
    for (const event of page.events) {
      if (isLiveEvent(event)) {
        expect([event.id, seen.has(event.siteId)]).toEqual([event.id, true]);
      }
      seen.add(event.id);
    }
    for (const participation of page.participations) {
      if (isLiveParticipation(participation)) {
        expect([participation.id, seen.has(participation.eventId)]).toEqual([
          participation.id,
          true,
        ]);
        for (const buddyId of participation.buddyIds) {
          expect([participation.id, seen.has(buddyId)]).toEqual([participation.id, true]);
        }
      }
    }
  }
}

describe('GET /api/sync/pull (db)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let fixtures: Fixtures;

  const server = () => request(app.getHttpServer());

  /** A raw pull of `device`: a native request with its Bearer. */
  const rawPull = (device: Device, query: string) =>
    server().get(`/api/sync/pull${query}`).set('Authorization', device.bearer);

  async function pull(
    device: Device,
    { cursor, limit }: { cursor?: string | undefined; limit?: number | undefined } = {},
  ): Promise<SyncPullResponse> {
    const parameters = new URLSearchParams({ v: '1' });
    if (cursor !== undefined) {
      parameters.set('cursor', cursor);
    }
    if (limit !== undefined) {
      parameters.set('limit', String(limit));
    }
    const response = await rawPull(device, `?${parameters.toString()}`).expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    return response.body as SyncPullResponse;
  }

  /** Every page of one session, from `cursor` (none: a full sync), until `hasMore` is false. */
  async function pullSession(
    device: Device,
    { cursor, limit }: { cursor?: string | undefined; limit?: number | undefined } = {},
  ): Promise<SyncPullResponse[]> {
    const pages: SyncPullResponse[] = [];
    let next = cursor;
    for (let page = 0; page < 100; page += 1) {
      const response = await pull(device, { cursor: next, limit });
      pages.push(response);
      if (!response.hasMore) {
        return pages;
      }
      next = response.nextCursor;
    }
    throw new Error('The session never ends');
  }

  const lastPage = (pages: readonly SyncPullResponse[]): SyncPullResponse => {
    const last = pages.at(-1);
    if (last === undefined) {
      throw new Error('No page');
    }
    return last;
  };
  const lastCursor = (pages: readonly SyncPullResponse[]): string => lastPage(pages).nextCursor;

  async function device(): Promise<Device> {
    const diver = await fixtures.diver();
    const account = await fixtures.account(diver.id);
    await fixtures.consent(diver.id);
    const sessions = app.get(SessionService);
    const mobile = await sessions.create(account.id, 'mobile', { rememberMe: true });
    const web = await sessions.create(account.id, 'web', { rememberMe: true });
    return { diver, bearer: `Bearer edm_${mobile.token}`, cookie: `edeep_sid=${web.token}` };
  }

  /** A same-origin page request of `owner`'s web session. */
  const web = (owner: Device) => ({
    delete: (path: string) =>
      server().delete(path).set('Cookie', owner.cookie).set('Sec-Fetch-Site', 'same-origin'),
    post: (path: string, body: object) =>
      server()
        .post(path)
        .set('Cookie', owner.cookie)
        .set('Sec-Fetch-Site', 'same-origin')
        .send(body),
  });

  const updatedAt = (target: EntityTarget<ObjectLiteral>, id: string): Promise<SyncInstant> =>
    fixtures.updatedAt(target, id);

  /**
   * Sets a row's `updated_at` by hand, its trigger disabled for the statement: a row committed late
   * with an earlier `updated_at` than rows already read (the case the window of D-03 covers).
   */
  async function forceUpdatedAt(table: string, id: string, instant: SyncInstant): Promise<void> {
    await dataSource.transaction(async (manager) => {
      await manager.query(`ALTER TABLE "${table}" DISABLE TRIGGER "trg_${table}__set_updated_at"`);
      await manager.query(`UPDATE "${table}" SET updated_at = $2::timestamptz WHERE id = $1`, [
        id,
        instant,
      ]);
      await manager.query(`ALTER TABLE "${table}" ENABLE TRIGGER "trg_${table}__set_updated_at"`);
    });
  }

  const shift = (instant: SyncInstant, micros: bigint): SyncInstant =>
    syncInstantFromMicros(syncInstantMicros(instant) + micros);

  beforeAll(async () => {
    await resetDatabaseBeforeBoot();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SyncThrottle)
      .useValue(new SyncThrottle({ pullRule: { capacity: 100_000, refillIntervalMs: 1 } }))
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app, { trustProxy: 0 });
    await app.init();
    dataSource = app.get(DataSource);
    await resetDatabase(dataSource);
    fixtures = new Fixtures(dataSource);
  });

  afterAll(async () => {
    await app?.close();
    restoreEnvironment();
  });

  describe('first pull, without cursor (§7.2, D-40)', () => {
    it('serves every row of the diver, at the microsecond, and every level', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const retired = await fixtures.addLevel({ isActive: false });
      const n3 = await fixtures.levelId('N3');
      const site = await fixtures.site(id);
      const buddy = await fixtures.buddy(id, { certificationLevelId: retired.id });
      const other = await fixtures.buddy(id, { firstName: 'Lou', lastName: 'Petit' });
      const event = await fixtures.event(id, site.id);
      const participation = await fixtures.participation(event.id, id, {
        certificationLevelId: n3,
        notes: HEALTH_MARKER,
      });
      await fixtures.diveBuddy(id, participation.id, other.id);
      await fixtures.diveBuddy(id, participation.id, buddy.id);
      // Entered out of order: served by position.
      await fixtures.observation(participation.id, 1, 'Barracuda');
      await fixtures.observation(participation.id, 0, 'Mérou', 2);
      await fixtures.observation(participation.id, 2, 'Anémone', 12);

      const page = await pull(owner);

      expect(page.sites).toStrictEqual([
        {
          id: site.id,
          name: 'La Vesse',
          locality: null,
          region: 'Côte Bleue',
          area: null,
          latitude: 43.33,
          longitude: 5.25,
          type: null,
          depthMinM: null,
          depthMaxM: null,
          accessNotes: null,
          createdVia: 'full',
          updatedAt: await updatedAt(DiveSite, site.id),
          deletedAt: null,
        },
      ]);
      expect(page.buddies).toHaveLength(2);
      expect(find(page.buddies, buddy.id)).toStrictEqual({
        id: buddy.id,
        firstName: 'Sam',
        lastName: 'Durand',
        certificationLevelId: retired.id,
        updatedAt: await updatedAt(Buddy, buddy.id),
        deletedAt: null,
      });
      expect(page.events).toStrictEqual([
        {
          id: event.id,
          siteId: site.id,
          startedAt: '2026-07-14T10:00:00+02:00',
          utcOffsetMinutes: 120,
          entryType: null,
          timeOfDay: null,
          weather: null,
          airTemperatureC: null,
          seaState: null,
          currentStrength: null,
          diveCenter: null,
          updatedAt: await updatedAt(DiveEvent, event.id),
          deletedAt: null,
        },
      ]);
      const [served] = page.participations;
      expect(page.participations).toHaveLength(1);
      expect(served).toMatchObject({
        id: participation.id,
        eventId: event.id,
        certificationLevelId: n3,
        maxDepthM: 20,
        durationMin: 45,
        waterTemperatureC: 18.5,
        visibilityM: 15,
        gasMix: 'AIR',
        notes: HEALTH_MARKER,
        observations: [
          { label: 'Mérou', count: 2 },
          { label: 'Barracuda', count: null },
          { label: 'Anémone', count: 12 },
        ],
        // The dive team touched the participation: its latest `updated_at` is served.
        updatedAt: await updatedAt(DiveParticipation, participation.id),
        deletedAt: null,
      });
      expect(
        [...(served !== undefined && isLiveParticipation(served) ? served.buddyIds : [])].sort(),
      ).toEqual([buddy.id, other.id].sort());

      // Every level, inactive ones included, with their rank.
      const levels = await dataSource.manager.find(CertificationLevel);
      expect(page.levels).toHaveLength(levels.length);
      expect(page.levels).toContainEqual({
        id: retired.id,
        agency: retired.agency,
        code: retired.code,
        label: retired.label,
        rank: retired.rank,
        isActive: false,
      });
      expect(page.levels?.map((level) => level.id).sort()).toEqual(
        levels.map((level) => level.id).sort(),
      );

      expect(page.hasMore).toBe(false);
      expect(page.serverTime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/);
      const cursor = cursorOf(page);
      expect(cursor.phase).toBe('start');
      expect(cursor.issuedAt).toBe(page.serverTime);
      expect(cursor.tables.participations).toStrictEqual({
        updatedAt: await updatedAt(DiveParticipation, participation.id),
        id: participation.id,
      });
    });

    it('an empty dive log: empty lists, the levels, a start cursor without any table', async () => {
      const owner = await device();

      const page = await pull(owner);

      expect(page).toMatchObject({
        sites: [],
        buddies: [],
        events: [],
        participations: [],
        hasMore: false,
      });
      expect(page.levels?.length).toBeGreaterThan(0);
      expect(cursorOf(page)).toMatchObject({
        phase: 'start',
        tables: { sites: null, buddies: null, events: null, participations: null },
      });
    });
  });

  describe('pagination and budget (§7.2-7)', () => {
    it('serves every row exactly once, in table order, the levels on the first page only', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const sites = [await fixtures.site(id), await fixtures.site(id), await fixtures.site(id)];
      const buddies = [await fixtures.buddy(id), await fixtures.buddy(id)];
      const dives = [];
      for (const site of sites.slice(0, 2)) {
        const event = await fixtures.event(id, site.id);
        const participation = await fixtures.participation(event.id, id);
        dives.push({ event, participation });
      }
      await fixtures.diveBuddy(id, dives[0]?.participation.id ?? '', buddies[1]?.id ?? '');

      const pages = await pullSession(owner, { limit: 2 });

      const served = servedIds(pages);
      expect(served.sites.sort()).toEqual(idsOf(sites).sort());
      expect(served.buddies.sort()).toEqual(idsOf(buddies).sort());
      expect(served.events.sort()).toEqual(dives.map(({ event }) => event.id).sort());
      expect(served.participations.sort()).toEqual(
        dives.map(({ participation }) => participation.id).sort(),
      );
      // 9 rows, 2 per page: 5 pages, each full but the last.
      expect(
        pages.map(
          (page) =>
            idsOf([...page.sites, ...page.buddies, ...page.events, ...page.participations]).length,
        ),
      ).toEqual([2, 2, 2, 2, 1]);
      expect(pages.map((page) => page.hasMore)).toEqual([true, true, true, true, false]);
      expect(pages.map((page) => cursorOf(page).phase)).toEqual([
        'continue',
        'continue',
        'continue',
        'continue',
        'start',
      ]);
      expect(pages[0]?.levels).not.toBeNull();
      expect(pages.slice(1).map((page) => page.levels)).toEqual([null, null, null, null]);
      // Sites, then buddies, then events, then participations: never back to an earlier table.
      const tables = pages.flatMap((page) => [
        ...page.sites.map(() => 0),
        ...page.buddies.map(() => 1),
        ...page.events.map(() => 2),
        ...page.participations.map(() => 3),
      ]);
      expect(tables).toEqual([...tables].sort());
      expectReferencesFirst(pages);
    });

    it('a budget used up by the sites: no buddy, event nor participation on that page', async () => {
      const owner = await device();
      const id = owner.diver.id;
      await fixtures.site(id);
      await fixtures.buddy(id);
      const { participation } = await fixtures.dive(id);

      const first = await pull(owner, { limit: 2 });

      expect(first.sites).toHaveLength(2);
      expect([first.buddies, first.events, first.participations]).toEqual([[], [], []]);
      expect(first.hasMore).toBe(true);

      const rest = await pullSession(owner, { cursor: first.nextCursor, limit: 2 });
      expect(servedIds(rest).participations).toEqual([participation.id]);
      expect(servedIds(rest).sites).toEqual([]);
    });

    it('rows sharing the same updated_at: ordered by id, none lost nor repeated', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const sites = [];
      for (let index = 0; index < 5; index += 1) {
        sites.push(await fixtures.site(id));
      }
      const same = await updatedAt(DiveSite, sites[0]?.id ?? '');
      for (const site of sites) {
        await forceUpdatedAt('dive_sites', site.id, same);
      }

      const pages = await pullSession(owner, { limit: 2 });

      expect(servedIds(pages).sites).toEqual(idsOf(sites).sort());
    });
  });

  describe('consistency under concurrent writes (§7.2-7)', () => {
    it('a site then an event referencing it, written between two pages: the site comes first', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const existing = await fixtures.site(id);

      // Page 1 reads the only site, then stops (budget of 1).
      const first = await pull(owner, { limit: 1 });
      expect(idsOf(first.sites)).toEqual([existing.id]);
      expect(first.hasMore).toBe(true);

      // Written between two pages, as the web would: a site, a buddy, then the dive using both.
      const site = await fixtures.site(id, { name: 'Nouveau site' });
      const buddy = await fixtures.buddy(id);
      const event = await fixtures.event(id, site.id);
      const participation = await fixtures.participation(event.id, id);
      await fixtures.diveBuddy(id, participation.id, buddy.id);

      const rest = await pullSession(owner, { cursor: first.nextCursor, limit: 1 });

      const pages = [first, ...rest];
      const pageOf = (rowId: string): number =>
        pages.findIndex((page) =>
          [...page.sites, ...page.buddies, ...page.events, ...page.participations].some(
            (row) => row.id === rowId,
          ),
        );
      expect(pageOf(site.id)).toBeGreaterThan(0);
      expect(pageOf(site.id)).toBeLessThanOrEqual(pageOf(event.id));
      expect(pageOf(buddy.id)).toBeLessThanOrEqual(pageOf(participation.id));
      expect(pageOf(event.id)).toBeLessThanOrEqual(pageOf(participation.id));
      expectReferencesFirst(pages);
      expect(servedIds(rest).events).toEqual([event.id]);
    });

    it('a large budget: the new site and its dive on the same page, site first', async () => {
      const owner = await device();
      const id = owner.diver.id;
      await fixtures.site(id);
      await fixtures.site(id);
      const first = await pull(owner, { limit: 1 });

      const { site, event, participation } = await fixtures.dive(id);

      const [second] = await pullSession(owner, { cursor: first.nextCursor, limit: 500 });

      expect(second).toBeDefined();
      if (second === undefined) {
        return;
      }
      expect(idsOf(second.sites)).toContain(site.id);
      expect(idsOf(second.events)).toEqual([event.id]);
      expect(idsOf(second.participations)).toEqual([participation.id]);
      expectReferencesFirst([first, second]);
    });

    it('a site and its dive committed during a page, once the sites are read: none of them on that page', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const existing = await fixtures.site(id);
      const sites = app.get(DiveSitesService);
      const readSites = sites.pullIn.bind(sites);
      type Written = { siteId: string; eventId: string; participationId: string };
      // Assigned in the mock: cast so that TypeScript does not narrow it to `null` here.
      let written = null as Written | null;
      // Within the page's transaction, right after its sites are read: another connection commits
      // a new site and a dive on it. In the page's snapshot, neither exists (REPEATABLE READ); a
      // fresh snapshot per statement would serve the event without its site.
      const spy = jest.spyOn(sites, 'pullIn').mockImplementationOnce(async (...args) => {
        const page = await readSites(...args);
        const site = await fixtures.site(id, { name: 'Commis pendant la page' });
        const event = await fixtures.event(id, site.id);
        const participation = await fixtures.participation(event.id, id);
        written = { siteId: site.id, eventId: event.id, participationId: participation.id };
        return page;
      });

      let page: SyncPullResponse;
      try {
        page = await pull(owner);
      } finally {
        spy.mockRestore();
      }

      expect(written).not.toBeNull();
      if (written === null) {
        return;
      }
      const { siteId, eventId, participationId } = written;
      expect(idsOf(page.sites)).toEqual([existing.id]);
      expect(page.events).toEqual([]);
      expect(page.participations).toEqual([]);
      expect(page.hasMore).toBe(false);

      const next = await pullSession(owner, { cursor: page.nextCursor });
      const pageOf = (rowId: string): number =>
        next.findIndex((candidate) =>
          [...candidate.sites, ...candidate.events, ...candidate.participations].some(
            (row) => row.id === rowId,
          ),
        );
      expect(pageOf(siteId)).toBeGreaterThanOrEqual(0);
      expect(pageOf(eventId)).toBeGreaterThanOrEqual(pageOf(siteId));
      expect(pageOf(participationId)).toBeGreaterThanOrEqual(pageOf(eventId));
      expectReferencesFirst(next, [existing.id]);
    });
  });

  describe('tombstones (§7.2-5)', () => {
    it('DELETE /api/dives/:id then pull: minimal tombstones of the event and the participation', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const buddy = await fixtures.buddy(id);
      const site = await fixtures.site(id);
      const event = await fixtures.event(id, site.id, { diveCenter: HEALTH_MARKER });
      const participation = await fixtures.participation(event.id, id, { notes: HEALTH_MARKER });
      await fixtures.diveBuddy(id, participation.id, buddy.id);
      await fixtures.observation(participation.id, 0, HEALTH_MARKER, 3);
      const before = await pullSession(owner);

      await web(owner).delete(`/api/dives/${event.id}`).expect(204);
      const after = await pullSession(owner, { cursor: lastCursor(before) });

      const eventTombstone = find(
        after.flatMap((page) => page.events),
        event.id,
      );
      const participationTombstone = find(
        after.flatMap((page) => page.participations),
        participation.id,
      );
      const [deleted] = await selectRows<{ deleted_at: string; p_deleted_at: string }>(
        dataSource,
        `SELECT ${syncInstantSql('e.deleted_at')} AS deleted_at,
                ${syncInstantSql('p.deleted_at')} AS p_deleted_at
           FROM dive_events e JOIN dive_participations p ON p.dive_event_id = e.id
          WHERE e.id = $1`,
        [event.id],
      );
      expect(eventTombstone).toStrictEqual({
        id: event.id,
        updatedAt: await updatedAt(DiveEvent, event.id),
        deletedAt: deleted?.deleted_at,
      });
      expect(participationTombstone).toStrictEqual({
        id: participation.id,
        updatedAt: await updatedAt(DiveParticipation, participation.id),
        deletedAt: deleted?.p_deleted_at,
      });
      // Nothing of the dive but the ids and instants: no health data, no team, no site.
      const text = JSON.stringify(after);
      expect(text).not.toContain(HEALTH_MARKER);
      // The site and the buddy are untouched, still live.
      expect(JSON.stringify(after.flatMap((page) => page.events))).not.toContain(site.id);

      // A full pull serves the tombstones too.
      const full = await pullSession(owner);
      expect(
        find(
          full.flatMap((page) => page.events),
          event.id,
        ),
      ).toStrictEqual(eventTombstone);
      expect(JSON.stringify(full)).not.toContain(HEALTH_MARKER);
    });

    it('a site merge: the source as a tombstone with mergedIntoId, its dives re-served on the target', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const target = await fixtures.site(id, { name: 'Cible' });
      const source = await fixtures.site(id, { name: 'Doublon', accessNotes: HEALTH_MARKER });
      const event = await fixtures.event(id, source.id);
      await fixtures.participation(event.id, id);
      const before = await pullSession(owner);

      await web(owner).post(`/api/sites/${source.id}/merge`, { targetId: target.id }).expect(200);
      const after = await pullSession(owner, { cursor: lastCursor(before) });

      const sites = after.flatMap((page) => page.sites);
      expect(find(sites, source.id)).toStrictEqual({
        id: source.id,
        updatedAt: await updatedAt(DiveSite, source.id),
        deletedAt: expect.stringMatching(
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/,
        ) as unknown,
        mergedIntoId: target.id,
      });
      expect(JSON.stringify(find(sites, source.id))).not.toContain(HEALTH_MARKER);
      // The target took over the empty fields of the source (RG-35): served again, completed.
      expect(find(sites, target.id)).toMatchObject({
        accessNotes: HEALTH_MARKER,
        updatedAt: await updatedAt(DiveSite, target.id),
        deletedAt: null,
      });
      const moved = find(
        after.flatMap((page) => page.events),
        event.id,
      );
      expect(moved).toMatchObject({ siteId: target.id, deletedAt: null });
      expect(moved.updatedAt).toBe(await updatedAt(DiveEvent, event.id));
      expectReferencesFirst(after, idsOf(before.flatMap((page) => page.sites)));
    });
  });

  describe('window of 5 s (§7.2-8, D-03)', () => {
    it('a row committed late with an earlier updated_at is read at the next session', async () => {
      const owner = await device();
      const id = owner.diver.id;
      // A writer that started first: its row's `updated_at` (clock_timestamp) predates the next.
      const runner = dataSource.createQueryRunner();
      await runner.connect();
      const late = randomUUID();
      try {
        await runner.startTransaction();
        await runner.manager.insert(DiveSite, {
          id: late,
          ownerId: id,
          name: 'Commis tard',
          region: 'Côte Bleue',
          latitude: 43.3,
          longitude: 5.2,
          createdVia: 'full',
        });
        const committed = await fixtures.site(id);

        const first = await pullSession(owner);
        expect(servedIds(first).sites).toEqual([committed.id]);

        await runner.commitTransaction();
        expect((await updatedAt(DiveSite, late)) < (await updatedAt(DiveSite, committed.id))).toBe(
          true,
        );

        const next = await pullSession(owner, { cursor: lastCursor(first) });
        expect(servedIds(next).sites).toContain(late);
      } finally {
        if (runner.isTransactionActive) {
          await runner.rollbackTransaction();
        }
        await runner.release();
      }
    });

    it('rewinds by exactly 5 s at the microsecond: just inside is read, just outside is not', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const last = await fixtures.site(id);
      const first = await pullSession(owner);
      const lastAt = await updatedAt(DiveSite, last.id);
      expect(cursorOf(lastPage(first)).tables.sites).toStrictEqual({
        updatedAt: lastAt,
        id: last.id,
      });

      const inside = await fixtures.site(id);
      const outside = await fixtures.site(id);
      await forceUpdatedAt('dive_sites', inside.id, shift(lastAt, -WINDOW_MICROS + 1n));
      await forceUpdatedAt('dive_sites', outside.id, shift(lastAt, -WINDOW_MICROS - 1n));

      const next = await pullSession(owner, { cursor: lastCursor(first) });

      const served = servedIds(next).sites;
      expect(served).toContain(inside.id);
      expect(served).not.toContain(outside.id);
      // The last row of the previous session is within the window too: read again (idempotent).
      expect(served).toContain(last.id);
    });

    it('between two pages of a session (continue): no rewind, nothing read twice', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const first = await fixtures.site(id);
      const second = await fixtures.site(id);

      const page1 = await pull(owner, { limit: 1 });
      expect(idsOf(page1.sites)).toEqual([first.id]);
      expect(cursorOf(page1).phase).toBe('continue');

      // Committed late, just before the row page 1 ended on.
      const late = await fixtures.site(id);
      await forceUpdatedAt('dive_sites', late.id, shift(await updatedAt(DiveSite, first.id), -1n));

      const rest = await pullSession(owner, { cursor: page1.nextCursor, limit: 1 });
      // Within 5 s of each other, yet neither the first row nor the late one is read again.
      expect(servedIds(rest).sites).toEqual([second.id]);

      // The next session catches the late row (and re-reads the recent ones).
      const nextSession = await pullSession(owner, { cursor: lastCursor(rest) });
      expect(servedIds(nextSession).sites).toContain(late.id);
    });

    it('a table read and found empty keeps the sub-cursor as sent: never stored rewound, no drift', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const gone = await fixtures.site(id);
      const first = await pullSession(owner);
      const sent = cursorOf(lastPage(first)).tables.sites;
      expect(sent).toStrictEqual({ updatedAt: await updatedAt(DiveSite, gone.id), id: gone.id });

      // The last row read disappears (hard delete, as a purge would): the rewound read finds none.
      await dataSource.getRepository(DiveSite).delete(gone.id);

      const second = await pullSession(owner, { cursor: lastCursor(first) });
      expect(second).toHaveLength(1);
      expect(servedIds(second).sites).toEqual([]);
      expect(cursorOf(lastPage(second)).tables.sites).toStrictEqual(sent);

      // Session after session, the same sub-cursor: it never drifts back by a window each time.
      const third = await pullSession(owner, { cursor: lastCursor(second) });
      expect(cursorOf(lastPage(third)).tables.sites).toStrictEqual(sent);
    });

    it('a table not read on the first page of a session keeps its rewound sub-cursor for the next page', async () => {
      const owner = await device();
      const id = owner.diver.id;
      await fixtures.site(id);
      const buddy = await fixtures.buddy(id);
      const first = await pullSession(owner);
      const sent = cursorOf(lastPage(first)).tables.buddies;
      expect(sent).toStrictEqual({ updatedAt: await updatedAt(Buddy, buddy.id), id: buddy.id });
      if (sent === null) {
        return;
      }

      // Budget of 1: the site, within the window, is read again; the buddies are not read.
      const page1 = await pull(owner, { cursor: lastCursor(first), limit: 1 });
      expect(page1.buddies).toEqual([]);
      expect(page1.hasMore).toBe(true);
      expect(cursorOf(page1).tables.buddies).toStrictEqual({
        updatedAt: shift(sent.updatedAt, -WINDOW_MICROS),
        id: sent.id,
      });

      // So the session still reads the window of the buddies (the last buddy again).
      const rest = await pullSession(owner, { cursor: page1.nextCursor, limit: 1 });
      expect(servedIds(rest).buddies).toEqual([buddy.id]);
    });
  });

  describe('purge horizon (§7.2-6)', () => {
    const cursorIssued = (issuedAt: Date): string =>
      encodeSyncCursor({
        phase: 'start',
        issuedAt: syncInstantAt(issuedAt),
        levelsAt: null,
        tables: { sites: null, buddies: null, events: null, participations: null },
      });

    it('a cursor issued more than 90 days ago: 409 full-sync-required', async () => {
      const owner = await device();
      const old = cursorIssued(new Date(Date.now() - 90 * DAY_MS - 60_000));

      const response = await rawPull(owner, `?v=1&cursor=${old}`).expect(409);

      expect(response.body).toStrictEqual({ statusCode: 409, code: 'full-sync-required' });
      expect(response.headers['cache-control']).toBe('no-store');
    });

    it('a cursor issued 89 days ago: 200', async () => {
      const owner = await device();
      await fixtures.site(owner.diver.id);

      const page = await pull(owner, {
        cursor: cursorIssued(new Date(Date.now() - 89 * DAY_MS)),
      });

      expect(page.sites).toHaveLength(1);
    });

    it('issuedAt of a full sync: its first page’s serverTime until its last page, then serverTime', async () => {
      const owner = await device();
      const id = owner.diver.id;
      await fixtures.site(id);
      await fixtures.site(id);
      await fixtures.site(id);

      const pages = await pullSession(owner, { limit: 1 });

      expect(pages.length).toBeGreaterThanOrEqual(3);
      const [head] = pages;
      const last = lastPage(pages);
      for (const page of pages.slice(0, -1)) {
        expect(cursorOf(page)).toMatchObject({ phase: 'continue', issuedAt: head?.serverTime });
      }
      expect(cursorOf(last)).toMatchObject({ phase: 'start', issuedAt: last.serverTime });
      expect(last.serverTime > (head?.serverTime ?? last.serverTime)).toBe(true);
    });

    it('issuedAt of a session from a start cursor: the previous session’s, kept until its last page', async () => {
      const owner = await device();
      const id = owner.diver.id;
      await fixtures.site(id);
      const previous = await pullSession(owner);
      const previousIssuedAt = cursorOf(lastPage(previous)).issuedAt;
      await fixtures.site(id);
      await fixtures.site(id);

      const pages = await pullSession(owner, { cursor: lastCursor(previous), limit: 1 });

      expect(pages.length).toBeGreaterThanOrEqual(3);
      for (const page of pages.slice(0, -1)) {
        expect(page.serverTime > previousIssuedAt).toBe(true);
        expect(cursorOf(page)).toMatchObject({ phase: 'continue', issuedAt: previousIssuedAt });
      }
      const last = lastPage(pages);
      expect(cursorOf(last)).toMatchObject({ phase: 'start', issuedAt: last.serverTime });
    });

    it('a session started 89 days after its cursor carries that instant: refused once beyond the horizon', async () => {
      const owner = await device();
      const id = owner.diver.id;
      await fixtures.site(id);
      await fixtures.site(id);
      const issuedAt = syncInstantAt(new Date(Date.now() - 89 * DAY_MS));

      const page1 = await pull(owner, { cursor: cursorIssued(new Date(issuedAt)), limit: 1 });

      expect(cursorOf(page1)).toMatchObject({ phase: 'continue', issuedAt });
      // The same continue cursor, its session having spanned the horizon: a full sync is due.
      const stale = encodeSyncCursor({
        ...cursorOf(page1),
        issuedAt: syncInstantAt(new Date(Date.now() - 90 * DAY_MS - 60_000)),
      });
      const response = await rawPull(owner, `?v=1&cursor=${stale}&limit=1`).expect(409);
      expect(response.body).toStrictEqual({ statusCode: 409, code: 'full-sync-required' });
    });
  });

  describe('purge (§7.2-10)', () => {
    it('tombstones beyond the horizon, once purged, are no longer served by a full pull', async () => {
      const owner = await device();
      const id = owner.diver.id;
      const buddy = await fixtures.buddy(id);
      const old = await fixtures.dive(id);
      const recent = await fixtures.dive(id);
      await web(owner).delete(`/api/dives/${old.event.id}`).expect(204);
      await web(owner).delete(`/api/dives/${recent.event.id}`).expect(204);
      await fixtures.ageTombstone('dive_participations', old.participation.id, 91);
      await fixtures.ageTombstone('dive_events', old.event.id, 91);
      await fixtures.ageTombstone('buddies', buddy.id, 91);
      await fixtures.ageTombstone('dive_sites', old.site.id, 91);
      const before = servedIds(await pullSession(owner));
      expect(before.events.sort()).toEqual([old.event.id, recent.event.id].sort());
      expect(before.buddies).toEqual([buddy.id]);

      await app.get(PurgeService).purge();
      const after = servedIds(await pullSession(owner));

      expect(after.sites).toEqual([recent.site.id]);
      expect(after.buddies).toEqual([]);
      expect(after.events).toEqual([recent.event.id]);
      expect(after.participations).toEqual([recent.participation.id]);
    });
  });

  describe('certification levels', () => {
    it('unchanged: null at the next session; changed or added: served again, complete', async () => {
      const owner = await device();
      const first = await pullSession(owner);
      expect(first[0]?.levels).not.toBeNull();

      const unchanged = await pullSession(owner, { cursor: lastCursor(first) });
      expect(unchanged.map((page) => page.levels)).toEqual([null]);

      const n2 = await fixtures.levelId('N2');
      await dataSource.query('UPDATE certification_levels SET is_active = false WHERE id = $1', [
        n2,
      ]);
      try {
        const changed = await pullSession(owner, { cursor: lastCursor(unchanged) });
        const total = await dataSource.manager.count(CertificationLevel);
        expect(changed[0]?.levels).toHaveLength(total);
        expect(changed[0]?.levels?.find((level) => level.id === n2)?.isActive).toBe(false);

        const again = await pullSession(owner, { cursor: lastCursor(changed) });
        expect(again[0]?.levels).toBeNull();

        const added = await fixtures.addLevel();
        const withAdded = await pullSession(owner, { cursor: lastCursor(again) });
        expect(withAdded[0]?.levels?.map((level) => level.id)).toContain(added.id);
      } finally {
        await dataSource.query('UPDATE certification_levels SET is_active = true WHERE id = $1', [
          n2,
        ]);
      }
    });
  });

  describe('authorization (§7.1): A never reads anything of B', () => {
    let a: Device;
    let b: Device;
    const ofB: string[] = [];
    const ofA: string[] = [];
    /** B's live rows, to forge a cursor on. */
    const liveOfB = { site: '', buddy: '', event: '', participation: '' };
    let cursorsOfB: string[] = [];

    beforeAll(async () => {
      a = await device();
      b = await device();
      for (const [owner, ids] of [
        [a, ofA],
        [b, ofB],
      ] as const) {
        const id = owner.diver.id;
        const buddy = await fixtures.buddy(id);
        const kept = await fixtures.dive(id, [buddy.id]);
        await fixtures.observation(kept.participation.id, 0, 'Mérou', 1);
        const deleted = await fixtures.dive(id);
        await web(owner).delete(`/api/dives/${deleted.event.id}`).expect(204);
        const merged = await fixtures.site(id);
        await web(owner)
          .post(`/api/sites/${merged.id}/merge`, { targetId: kept.site.id })
          .expect(200);
        const gone = await fixtures.buddy(id);
        await fixtures.ageTombstone('buddies', gone.id, 1);
        ids.push(
          id,
          buddy.id,
          gone.id,
          merged.id,
          ...Object.values(kept).map((row: Row) => row.id),
          ...Object.values(deleted).map((row: Row) => row.id),
        );
        if (owner === b) {
          Object.assign(liveOfB, {
            site: kept.site.id,
            buddy: buddy.id,
            event: kept.event.id,
            participation: kept.participation.id,
          });
        }
      }
      const pagesOfB = await pullSession(b, { limit: 2 });
      cursorsOfB = pagesOfB.map((page) => page.nextCursor);
    });

    const expectNothingOfB = (pages: readonly SyncPullResponse[]) => {
      const text = JSON.stringify(pages);
      for (const marker of ofB) {
        expect([marker, text.includes(marker)]).toEqual([marker, false]);
      }
      const served = servedIds(pages);
      for (const id of [
        ...served.sites,
        ...served.buddies,
        ...served.events,
        ...served.participations,
      ]) {
        expect([id, ofA.includes(id)]).toEqual([id, true]);
      }
    };

    it('B’s own pull serves B’s rows, tombstones included (control)', async () => {
      const pages = await pullSession(b);
      const served = servedIds(pages);

      expect(served.sites).toHaveLength(3);
      expect(served.buddies).toHaveLength(2);
      expect(served.events).toHaveLength(2);
      expect(served.participations).toHaveLength(2);
      const text = JSON.stringify(pages);
      for (const id of ofB.slice(1)) {
        expect([id, text.includes(id)]).toEqual([id, true]);
      }
    });

    it('A’s full pull: only A’s rows, tombstones included, page by page', async () => {
      const pages = await pullSession(a, { limit: 2 });

      expectNothingOfB(pages);
      expect(servedIds(pages).sites).toHaveLength(3);
    });

    it('every cursor of B replayed by A: only A’s rows', async () => {
      expect(cursorsOfB.length).toBeGreaterThan(1);
      for (const cursor of cursorsOfB) {
        const pages = await pullSession(a, { cursor, limit: 3 });
        expectNothingOfB(pages);
      }
    });

    it('a cursor forged on B’s ids, from the epoch: only A’s rows', async () => {
      const epoch = syncInstantAt(new Date(0));
      for (const phase of ['start', 'continue'] as const) {
        const forged = encodeSyncCursor({
          phase,
          issuedAt: syncInstantAt(new Date()),
          levelsAt: null,
          tables: {
            sites: { updatedAt: epoch, id: liveOfB.site },
            buddies: { updatedAt: epoch, id: liveOfB.buddy },
            events: { updatedAt: epoch, id: liveOfB.event },
            participations: { updatedAt: epoch, id: liveOfB.participation },
          },
        });

        const pages = await pullSession(a, { cursor: forged });

        expectNothingOfB(pages);
        expect(servedIds(pages).participations).toHaveLength(2);
      }
    });

    it.each<[string, () => string]>([
      ['not JSON', () => Buffer.from('{"v":1', 'utf8').toString('base64url')],
      [
        'a non-UUID id',
        () =>
          Buffer.from(
            JSON.stringify({
              v: 1,
              phase: 'start',
              issuedAt: '2026-12-18T10:00:00.000000Z',
              levelsAt: null,
              sites: { updatedAt: '2026-12-18T10:00:00.000000Z', id: "' OR 1=1 --" },
              buddies: null,
              events: null,
              participations: null,
            }),
          ).toString('base64url'),
      ],
      [
        'an instant out of format',
        () =>
          Buffer.from(
            JSON.stringify({
              v: 1,
              phase: 'start',
              issuedAt: '2026-12-18T10:00:00Z',
              levelsAt: null,
              sites: null,
              buddies: null,
              events: null,
              participations: null,
            }),
          ).toString('base64url'),
      ],
      ['over 1 024 characters', () => 'A'.repeat(1_025)],
    ])('a forged cursor (%s): 400 cursor malformed', async (_case, cursor) => {
      const response = await rawPull(a, `?v=1&cursor=${cursor()}`).expect(400);

      expect(response.body).toStrictEqual({
        statusCode: 400,
        code: 'validation-failed',
        fieldErrors: { cursor: ['malformed'] },
      });
    });

    it('a web cookie of A: 401, nothing served', async () => {
      const response = await server()
        .get('/api/sync/pull?v=1')
        .set('Cookie', a.cookie)
        .set('Sec-Fetch-Site', 'same-origin')
        .expect(401);

      expect(response.body).toStrictEqual({ statusCode: 401, code: 'unauthenticated' });
    });
  });

  describe('protocol version (§7.2-11)', () => {
    it('v=2: 409 client-outdated, even with a malformed cursor', async () => {
      const owner = await device();

      const response = await rawPull(owner, '?v=2&cursor=bad&limit=0').expect(409);

      expect(response.body).toStrictEqual({ statusCode: 409, code: 'client-outdated' });
      expect(response.headers['cache-control']).toBe('no-store');
    });
  });
});
