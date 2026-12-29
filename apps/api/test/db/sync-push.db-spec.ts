// First: the environment of `AppModule` (see the file).
import { resetDatabaseBeforeBoot, restoreEnvironment } from './support/app-environment';
import { randomUUID } from 'node:crypto';
import type {
  ApiDomainErrorResponse,
  SiteWriteRequest,
  SyncChange,
  SyncDiveWrite,
  SyncPushResponse,
  SyncPushResult,
  SyncSiteWrite,
} from '@e-deep/shared';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/configure-app';
import { SessionService } from '../../src/modules/auth/session.service';
import type { SyncInstant } from '../../src/common/sync/sync-instant';
import { BuddiesService } from '../../src/modules/buddies/buddies.service';
import { Buddy } from '../../src/modules/buddies/buddy.entity';
import { DiveShare } from '../../src/modules/dive-shares/dive-share.entity';
import { DiveSite } from '../../src/modules/dive-sites/dive-site.entity';
import { DiveSitesService } from '../../src/modules/dive-sites/dive-sites.service';
import { DiveEvent } from '../../src/modules/dives/dive-event.entity';
import { DiveParticipation } from '../../src/modules/dives/dive-participation.entity';
import { DivesService } from '../../src/modules/dives/dives.service';
import { SyncThrottle } from '../../src/modules/sync/sync-throttle';
import { diveWriteRequest, type DiveWriteRequestOverrides } from '../support/dive-write-request';
import { siteCreateRequest } from '../support/site-request';
import { Fixtures, shiftSyncInstant, syncInstantAt, type FixtureDiver } from './support/fixtures';
import { resetDatabase } from './support/test-database';

// `POST /api/sync/push` end to end (D-39, D-41, D-43, D-44, D85): the whole `AppModule` on the
// `_test` database, real mobile and web sessions. The scenarios of plan mobile-foundations §7.2 on
// the push side (1 to 6, 9, 11), the push rows of the authorization matrix of §7.1, the sites, and
// the pitfall of ARCHITECTURE §11 (no push path rewrites a tombstone). The proposals reconciled by
// the push are in `dive-shares.db-spec.ts`.

const DAY_MS = 86_400_000;

/** Any string (`expect.any` is typed `any`). */
const anyString: unknown = expect.any(String);

/** A UUIDv7 shape (version nibble 7, variant of `randomUUID`): what the client draws (D49). */
function uuidV7(): string {
  const id = randomUUID();
  return `${id.slice(0, 14)}7${id.slice(15)}`;
}

interface Device {
  readonly diver: FixtureDiver;
  readonly accountId: string;
  readonly bearer: string;
  readonly cookie: string;
}

/** The `updatedAt` of an `applied` result (fails the test on anything else). */
function appliedAt(result: SyncPushResult | undefined): SyncInstant {
  if (result?.status !== 'applied') {
    throw new Error(`Expected applied, got ${JSON.stringify(result)}`);
  }
  return result.updatedAt as SyncInstant;
}

/** The web body of a site (`PUT /api/sites/:id`), field by field. */
function webSite(site: SyncSiteWrite, values: Partial<SiteWriteRequest> = {}): SiteWriteRequest {
  return {
    id: site.id,
    name: site.name,
    locality: site.locality,
    region: site.region,
    area: site.area,
    latitude: site.latitude,
    longitude: site.longitude,
    type: site.type,
    depthMinM: site.depthMinM,
    depthMaxM: site.depthMaxM,
    accessNotes: site.accessNotes,
    ...values,
  };
}

/** `dive` moved onto the existing site `siteId`. */
function onSite(dive: SyncDiveWrite, siteId: string): SyncDiveWrite {
  return {
    ...dive,
    event: { ...dive.event, siteId },
    site: { id: siteId, name: 'La Vesse', isNew: false },
  };
}

/** The web body of a dive (`PUT /api/dives/:id`), field by field. */
function webDive(dive: SyncDiveWrite, baseUpdatedAt: string | null = null) {
  const { event, participation, observations, site, buddies } = dive;
  return { event, participation, observations, site, buddies, baseUpdatedAt };
}

function siteRecord(values: Partial<SyncSiteWrite> = {}): SyncSiteWrite {
  return { ...siteCreateRequest({ id: uuidV7() }), baseUpdatedAt: null, ...values };
}

/** A dive record on `siteId`, built from the web body without `fromShareId` (none by default). */
function diveRecord(
  siteId: string,
  overrides: DiveWriteRequestOverrides = {},
  baseUpdatedAt: string | null = null,
): SyncDiveWrite {
  const { event, participation, observations, site, buddies } = diveWriteRequest({
    ...overrides,
    event: { id: uuidV7(), siteId, ...overrides.event },
  });
  return { event, participation, observations, site, buddies, baseUpdatedAt };
}

describe('POST /api/sync/push (smoke)', () => {
  let app: NestExpressApplication;
  let dataSource: DataSource;
  let fixtures: Fixtures;

  const server = () => request(app.getHttpServer());

  async function device(): Promise<Device> {
    const diver = await fixtures.diver();
    const account = await fixtures.account(diver.id);
    await fixtures.consent(diver.id);
    const sessions = app.get(SessionService);
    const mobile = await sessions.create(account.id, 'mobile', { rememberMe: true });
    const web = await sessions.create(account.id, 'web', { rememberMe: true });
    return {
      diver,
      accountId: account.id,
      bearer: `Bearer edm_${mobile.token}`,
      cookie: `edeep_sid=${web.token}`,
    };
  }

  const rawPush = (owner: Device, body: unknown) =>
    server()
      .post('/api/sync/push')
      .set('Authorization', owner.bearer)
      .send(body as object);

  async function push(
    owner: Device,
    changes: readonly SyncChange[] | readonly Record<string, unknown>[],
    lastPulledAt: string = syncInstantAt(new Date()),
  ): Promise<SyncPushResponse> {
    const response = await rawPush(owner, { protocolVersion: 1, lastPulledAt, changes }).expect(
      200,
    );
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.body as SyncPushResponse;
    expect(body.results).toHaveLength(changes.length);
    return body;
  }

  beforeAll(async () => {
    await resetDatabaseBeforeBoot();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SyncThrottle)
      .useValue(new SyncThrottle({ pushRule: { capacity: 100_000, refillIntervalMs: 1 } }))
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

  it('a site, then a dive on it: two applied, at the microsecond; replayed: the same results, no duplicate', async () => {
    const owner = await device();
    const site = siteRecord();
    const dive = diveRecord(site.id);
    const changes: SyncChange[] = [
      { kind: 'site', record: site },
      { kind: 'dive', record: dive },
    ];

    const first = await push(owner, changes);

    expect(first.results).toEqual([
      {
        status: 'applied',
        id: site.id,
        updatedAt: await fixtures.updatedAt(DiveSite, site.id),
      },
      { status: 'applied', id: dive.event.id, updatedAt: anyString },
    ]);
    const again = await push(owner, changes);
    expect(again.results).toEqual(first.results);
    expect(await dataSource.manager.countBy(DiveEvent, { creatorId: owner.diver.id })).toBe(1);
    expect(await dataSource.manager.countBy(DiveSite, { ownerId: owner.diver.id })).toBe(1);
  });

  it('an invalid record between two valid ones: invalid with its path, the others applied', async () => {
    const owner = await device();
    const site = siteRecord();
    const invalidDive = {
      ...diveRecord(site.id, { participation: { maxDepthM: 351 } }),
      fromShareId: randomUUID(),
    };
    const nonV7 = siteRecord({ id: randomUUID() });

    const { results } = await push(owner, [
      { kind: 'site', record: site },
      { kind: 'dive', record: invalidDive },
      { kind: 'site', record: nonV7 },
      { kind: 'site', record: siteRecord() },
    ]);

    expect(results.map(({ status }) => status)).toEqual([
      'applied',
      'invalid',
      'invalid',
      'applied',
    ]);
    expect(results[1]).toEqual({
      status: 'invalid',
      id: invalidDive.event.id,
      fieldErrors: {
        'changes.1.record._unknown': ['unknown'],
        'changes.1.record.participation.maxDepthM': ['max'],
      },
    });
    expect(results[2]).toEqual({
      status: 'invalid',
      id: nonV7.id,
      fieldErrors: { 'changes.2.record.id': ['uuid-v7'] },
    });
    expect(await dataSource.manager.existsBy(DiveSite, { id: nonV7.id })).toBe(false);
  });

  it('a dive changed on the web since the base: rejected conflict with the server state; with the new base: applied', async () => {
    const owner = await device();
    const site = siteRecord();
    const dive = diveRecord(site.id);
    const created = await push(owner, [
      { kind: 'site', record: site },
      { kind: 'dive', record: dive },
    ]);
    const base = created.results[1]?.status === 'applied' ? created.results[1].updatedAt : null;
    await server()
      .put(`/api/dives/${dive.event.id}`)
      .set('Cookie', owner.cookie)
      .set('Sec-Fetch-Site', 'same-origin')
      .send({
        ...dive,
        participation: { ...dive.participation, notes: 'web' },
        baseUpdatedAt: null,
      })
      .expect(200);

    const edited = { ...dive, participation: { ...dive.participation, durationMin: 40 } };
    const stale = await push(owner, [{ kind: 'dive', record: { ...edited, baseUpdatedAt: base } }]);

    expect(stale.results[0]).toMatchObject({
      status: 'rejected',
      id: dive.event.id,
      reason: 'conflict',
      current: {
        kind: 'dive',
        event: { id: dive.event.id, deletedAt: null },
        participation: { notes: 'web', durationMin: dive.participation.durationMin },
      },
    });
    const current = stale.results[0]?.status === 'rejected' ? stale.results[0].current : null;
    const serverBase =
      current?.kind === 'dive'
        ? [current.event.updatedAt, current.participation.updatedAt].sort().at(-1)
        : undefined;
    const fresh = await push(owner, [
      { kind: 'dive', record: { ...edited, baseUpdatedAt: serverBase ?? null } },
    ]);
    expect(fresh.results[0]).toMatchObject({ status: 'applied', id: dive.event.id });
  });

  it('dive-delete: applied, replayed alike; a write on it then: stale-restore; an unknown id: not-found', async () => {
    const owner = await device();
    const site = siteRecord();
    const dive = diveRecord(site.id);
    const created = await push(owner, [
      { kind: 'site', record: site },
      { kind: 'dive', record: dive },
    ]);
    const base = created.results[1]?.status === 'applied' ? created.results[1].updatedAt : '';
    const deletion: SyncChange = { kind: 'dive-delete', id: dive.event.id, baseUpdatedAt: base };

    const deleted = await push(owner, [deletion]);
    const replayed = await push(owner, [deletion]);
    const unknown = uuidV7();
    const after = await push(owner, [
      { kind: 'dive', record: { ...dive, baseUpdatedAt: base } },
      { kind: 'dive-delete', id: unknown, baseUpdatedAt: base },
    ]);

    expect(deleted.results[0]).toMatchObject({ status: 'applied', id: dive.event.id });
    expect(replayed.results).toEqual(deleted.results);
    expect(after.results).toEqual([
      {
        status: 'rejected',
        id: dive.event.id,
        reason: 'stale-restore',
        current: {
          kind: 'dive',
          event: { id: dive.event.id, updatedAt: anyString, deletedAt: anyString },
          participation: { id: anyString, updatedAt: anyString, deletedAt: anyString },
        },
      },
      { status: 'failed', id: unknown, code: 'not-found' },
    ]);
  });

  it("another diver's ids: identifier-conflict for a site, not-found for a dive-delete, B unchanged", async () => {
    const owner = await device();
    const other = await device();
    const siteOfB = siteRecord();
    const diveOfB = diveRecord(siteOfB.id);
    const created = await push(other, [
      { kind: 'site', record: siteOfB },
      { kind: 'dive', record: diveOfB },
    ]);
    const base = created.results[1]?.status === 'applied' ? created.results[1].updatedAt : '';

    const { results } = await push(owner, [
      { kind: 'site', record: { ...siteOfB, name: 'Taken' } },
      { kind: 'dive-delete', id: diveOfB.event.id, baseUpdatedAt: base },
    ]);

    expect(results).toEqual([
      { status: 'failed', id: siteOfB.id, code: 'identifier-conflict' },
      { status: 'failed', id: diveOfB.event.id, code: 'not-found' },
    ]);
    expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: siteOfB.id })).toMatchObject({
      name: siteOfB.name,
    });
    expect(
      await dataSource.manager.findOneByOrFail(DiveEvent, { id: diveOfB.event.id }),
    ).toMatchObject({ deletedAt: null });
  });

  it('a deleted contact whose level changes: restored by the dive, its level written onto the live row', async () => {
    const owner = await device();
    const site = siteRecord();
    const contact = await fixtures.buddy(owner.diver.id, { deletedAt: new Date() });
    const n3 = await fixtures.levelId('N3');
    const dive = diveRecord(site.id, {
      buddies: [
        {
          id: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
          levelCode: 'N3',
          isNew: false,
        },
      ],
    });

    const { results } = await push(owner, [
      { kind: 'site', record: site },
      { kind: 'dive', record: dive },
    ]);

    expect(results.map(({ status }) => status)).toEqual(['applied', 'applied']);
    expect(await dataSource.manager.findOneByOrFail(Buddy, { id: contact.id })).toMatchObject({
      deletedAt: null,
      certificationLevelId: n3,
    });
  });

  it('lastPulledAt beyond the horizon: 409 full-sync-required, nothing applied', async () => {
    const owner = await device();
    const site = siteRecord();

    const response = await rawPush(owner, {
      protocolVersion: 1,
      lastPulledAt: syncInstantAt(new Date(Date.now() - 91 * DAY_MS)),
      changes: [{ kind: 'site', record: site }],
    }).expect(409);

    expect(response.body).toEqual<ApiDomainErrorResponse>({
      statusCode: 409,
      code: 'full-sync-required',
    });
    expect(await dataSource.manager.existsBy(DiveSite, { id: site.id })).toBe(false);
  });

  it('protocolVersion 2: 409 client-outdated, before the 400 of a malformed envelope', async () => {
    const owner = await device();

    const response = await rawPush(owner, { protocolVersion: 2, changes: 'nope' }).expect(409);

    expect(response.body).toEqual<ApiDomainErrorResponse>({
      statusCode: 409,
      code: 'client-outdated',
    });
  });

  it('a malformed envelope: 400 with every error, echoing nothing', async () => {
    const owner = await device();
    const marker = 'zq-echo-marker';

    const response = await rawPush(owner, {
      lastPulledAt: marker,
      changes: [{ kind: marker }, { kind: 'site', record: marker }],
      [marker]: true,
    }).expect(400);

    expect(response.body).toEqual({
      statusCode: 400,
      code: 'validation-failed',
      fieldErrors: {
        protocolVersion: ['required'],
        lastPulledAt: ['sync-instant'],
        'changes.0.kind': ['in'],
        'changes.1.record': ['type'],
        _unknown: ['unknown'],
      },
    });
    expect(JSON.stringify(response.body)).not.toContain(marker);
  });

  // -- Helpers of the suites below ---------------------------------------------------------------

  /** A web request of `owner` (same-origin page, session cookie). */
  const web = (owner: Device, method: 'put' | 'delete' | 'post', path: string) =>
    server()[method](path).set('Cookie', owner.cookie).set('Sec-Fetch-Site', 'same-origin');

  /** `updated_at` of the event and of the participation of a dive, at the microsecond. */
  async function diveInstants(eventId: string) {
    const participation = await dataSource.manager.findOneByOrFail(DiveParticipation, {
      diveEventId: eventId,
    });
    return {
      event: await fixtures.updatedAt(DiveEvent, eventId),
      participation: await fixtures.updatedAt(DiveParticipation, participation.id),
    };
  }

  /** `max(event.updated_at, participation.updated_at)`: the base the pull gives the client. */
  async function diveBase(owner: Device, eventId: string): Promise<SyncInstant> {
    const base = await app
      .get(DivesService)
      .readDiveUpdatedAtIn(dataSource.manager, owner.diver.id, eventId);
    if (base === null) {
      throw new Error('Dive not found');
    }
    return base;
  }

  /** A site and a dive on it, pushed by `owner`: their records and the dive's base. */
  async function pushedDive(owner: Device, overrides: DiveWriteRequestOverrides = {}) {
    const site = siteRecord();
    const dive = diveRecord(site.id, overrides);
    const { results } = await push(owner, [
      { kind: 'site', record: site },
      { kind: 'dive', record: dive },
    ]);
    return { site, dive, siteBase: appliedAt(results[0]), base: appliedAt(results[1]) };
  }

  /** Spies on the `upsertIn` of the contacts and the sites: what the push wrote through them. */
  function spyUpserts() {
    const buddies = jest.spyOn(app.get(BuddiesService), 'upsertIn');
    const sites = jest.spyOn(app.get(DiveSitesService), 'upsertIn');
    return {
      buddies,
      sites,
      /** No call wrote a tombstone, nor answered one (ARCHITECTURE §11). */
      async expectNoTombstoneWritten(): Promise<void> {
        for (const spy of [buddies, sites]) {
          for (const [, , write] of spy.mock.calls) {
            expect(write.deleted).toBe(false);
          }
          for (const { value } of spy.mock.results) {
            const result = (await value) as { readonly current: { readonly deletedAt: unknown } };
            expect(result.current.deletedAt).toBeNull();
          }
        }
      },
      restore(): void {
        buddies.mockRestore();
        sites.mockRestore();
      },
    };
  }

  describe('§7.2 scenarios, push side', () => {
    it('1 replay: a whole batch pushed twice gives the same results, no row twice, nothing rewritten', async () => {
      const owner = await device();
      const kept = await pushedDive(owner);
      const site = siteRecord();
      const quickSiteId = uuidV7();
      const buddyId = uuidV7();
      const dive = diveRecord(quickSiteId, {
        site: { name: 'Le Tombant', isNew: true },
        buddies: [
          { id: buddyId, firstName: 'Lucas', lastName: 'Bernard', levelCode: 'N2', isNew: true },
        ],
        observations: [{ label: 'Mérou', count: 2 }],
      });
      const changes: SyncChange[] = [
        { kind: 'site', record: site },
        { kind: 'dive', record: dive },
        { kind: 'dive-delete', id: kept.dive.event.id, baseUpdatedAt: kept.base },
        { kind: 'site', record: siteRecord({ id: randomUUID() }) },
      ];

      const first = await push(owner, changes);
      const instants = {
        site: await fixtures.updatedAt(DiveSite, site.id),
        quickSite: await fixtures.updatedAt(DiveSite, quickSiteId),
        buddy: await fixtures.updatedAt(Buddy, buddyId),
        dive: await diveInstants(dive.event.id),
        deleted: await diveInstants(kept.dive.event.id),
      };
      const again = await push(owner, changes);

      expect(first.results.map(({ status }) => status)).toEqual([
        'applied',
        'applied',
        'applied',
        'invalid',
      ]);
      expect(again.results).toEqual(first.results);
      expect({
        site: await fixtures.updatedAt(DiveSite, site.id),
        quickSite: await fixtures.updatedAt(DiveSite, quickSiteId),
        buddy: await fixtures.updatedAt(Buddy, buddyId),
        dive: await diveInstants(dive.event.id),
        deleted: await diveInstants(kept.dive.event.id),
      }).toEqual(instants);
      const owned = { creatorId: owner.diver.id };
      expect(await dataSource.manager.countBy(DiveEvent, owned)).toBe(2);
      expect(await dataSource.manager.countBy(DiveParticipation, { diverId: owner.diver.id })).toBe(
        2,
      );
      expect(await dataSource.manager.countBy(DiveSite, { ownerId: owner.diver.id })).toBe(3);
      expect(await dataSource.manager.countBy(Buddy, { ownerId: owner.diver.id })).toBe(1);
    });

    it('1 replay: a batch of modifications replayed (500 mid-batch, lost response): the same applied results, nothing rewritten, proposals unchanged', async () => {
      const owner = await device();
      const friend = await fixtures.diver();
      await fixtures.connection(owner.diver.id, friend.id);
      const contact = await fixtures.buddy(owner.diver.id, { linkedDiverId: friend.id });
      const { site, dive, siteBase, base } = await pushedDive(owner, {
        buddies: [
          {
            id: contact.id,
            firstName: contact.firstName,
            lastName: contact.lastName,
            levelCode: null,
            isNew: false,
          },
        ],
      });
      const changes: SyncChange[] = [
        { kind: 'site', record: { ...site, depthMaxM: 40, baseUpdatedAt: siteBase } },
        {
          kind: 'dive',
          record: {
            ...dive,
            participation: { ...dive.participation, durationMin: 40 },
            baseUpdatedAt: base,
          },
        },
      ];

      const first = await push(owner, changes);
      const instants = {
        site: await fixtures.updatedAt(DiveSite, site.id),
        dive: await diveInstants(dive.event.id),
      };
      const shares = await dataSource.manager.findBy(DiveShare, { sourceEventId: dive.event.id });
      const writes = {
        ...spyUpserts(),
        dives: jest.spyOn(app.get(DivesService), 'upsertDiveIn'),
      };
      let again: SyncPushResponse;
      try {
        again = await push(owner, changes);
        expect(writes.sites).not.toHaveBeenCalled();
        expect(writes.buddies).not.toHaveBeenCalled();
        expect(writes.dives).not.toHaveBeenCalled();
      } finally {
        writes.restore();
        writes.dives.mockRestore();
      }

      expect(first.results).toEqual([
        { status: 'applied', id: site.id, updatedAt: instants.site },
        {
          status: 'applied',
          id: dive.event.id,
          updatedAt: [instants.dive.event, instants.dive.participation].sort().at(-1),
        },
      ]);
      expect(again.results).toEqual(first.results);
      expect({
        site: await fixtures.updatedAt(DiveSite, site.id),
        dive: await diveInstants(dive.event.id),
      }).toEqual(instants);
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: site.id })).toMatchObject({
        depthMaxM: 40,
      });
      expect(
        await dataSource.manager.findOneByOrFail(DiveParticipation, {
          diveEventId: dive.event.id,
        }),
      ).toMatchObject({ durationMin: 40 });
      expect(shares).toEqual([
        expect.objectContaining({ recipientId: friend.id, status: 'pending' }),
      ]);
      expect(await dataSource.manager.findBy(DiveShare, { sourceEventId: dive.event.id })).toEqual(
        shares,
      );
      expect(await dataSource.manager.countBy(DiveEvent, { creatorId: owner.diver.id })).toBe(1);
      expect(await dataSource.manager.countBy(DiveSite, { ownerId: owner.diver.id })).toBe(1);
    });

    it('1 replay: a restoration replayed: applied alike, nothing rewritten; on the tombstone, the same content on an older base stays a stale-restore', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner);
      const site = siteRecord();
      const { results: created } = await push(owner, [{ kind: 'site', record: site }]);
      const siteBase = appliedAt(created[0]);
      await web(owner, 'delete', `/api/dives/${dive.event.id}`).expect(204);
      await web(owner, 'delete', `/api/sites/${site.id}`).expect(204);
      const tombstones = {
        site: await fixtures.updatedAt(DiveSite, site.id),
        dive: await diveInstants(dive.event.id),
      };

      // Identical content, a base older than the deletion: never a replay.
      const stale = await push(owner, [
        { kind: 'site', record: { ...site, baseUpdatedAt: siteBase } },
        { kind: 'dive', record: { ...dive, baseUpdatedAt: base } },
      ]);
      expect(stale.results).toMatchObject([
        { status: 'rejected', reason: 'stale-restore' },
        { status: 'rejected', reason: 'stale-restore' },
      ]);
      expect({
        site: await fixtures.updatedAt(DiveSite, site.id),
        dive: await diveInstants(dive.event.id),
      }).toEqual(tombstones);

      const restorations: SyncChange[] = [
        { kind: 'site', record: { ...site, name: 'Renamed', baseUpdatedAt: tombstones.site } },
        {
          kind: 'dive',
          record: { ...dive, baseUpdatedAt: await diveBase(owner, dive.event.id) },
        },
      ];
      const first = await push(owner, restorations);
      const restored = {
        site: await fixtures.updatedAt(DiveSite, site.id),
        dive: await diveInstants(dive.event.id),
      };
      const again = await push(owner, restorations);

      expect(first.results).toEqual([
        { status: 'applied', id: site.id, updatedAt: restored.site },
        {
          status: 'applied',
          id: dive.event.id,
          updatedAt: [restored.dive.event, restored.dive.participation].sort().at(-1),
        },
      ]);
      expect(again.results).toEqual(first.results);
      expect({
        site: await fixtures.updatedAt(DiveSite, site.id),
        dive: await diveInstants(dive.event.id),
      }).toEqual(restored);
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: site.id })).toMatchObject({
        name: 'Renamed',
        deletedAt: null,
      });
      expect(
        await dataSource.manager.findOneByOrFail(DiveEvent, { id: dive.event.id }),
      ).toMatchObject({ deletedAt: null });
    });

    it('2 order: a dive before its site creates it by name (quick); the full site then conflicts with it', async () => {
      const owner = await device();
      const site = siteRecord({ name: 'Pointe de la Revellata' });
      const dive = diveRecord(site.id, { site: { name: site.name, isNew: true } });

      const { results } = await push(owner, [
        { kind: 'dive', record: dive },
        { kind: 'site', record: site },
      ]);

      expect(results[0]).toEqual({
        status: 'applied',
        id: dive.event.id,
        updatedAt: await diveBase(owner, dive.event.id),
      });
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: site.id })).toMatchObject({
        ownerId: owner.diver.id,
        name: site.name,
        createdVia: 'quick',
        locality: null,
        deletedAt: null,
      });
      // The site exists now: a creation (no base) with another content is a conflict (D-41).
      expect(results[1]).toEqual({
        status: 'rejected',
        id: site.id,
        reason: 'conflict',
        current: {
          kind: 'site',
          row: expect.objectContaining({
            id: site.id,
            name: site.name,
            createdVia: 'quick',
            updatedAt: await fixtures.updatedAt(DiveSite, site.id),
            deletedAt: null,
          }) as unknown,
        },
      });
    });

    it('2 order: a dive on a site neither known nor created: failed invalid-reference, nothing created', async () => {
      const owner = await device();
      const site = siteRecord();
      const dive = diveRecord(site.id);

      const { results } = await push(owner, [
        { kind: 'dive', record: dive },
        { kind: 'site', record: site },
      ]);

      expect(results).toEqual([
        { status: 'failed', id: dive.event.id, code: 'invalid-reference' },
        { status: 'applied', id: site.id, updatedAt: anyString },
      ]);
      expect(await dataSource.manager.existsBy(DiveEvent, { id: dive.event.id })).toBe(false);
    });

    it('3 isolation: an invalid and a failed record in the middle; the others applied, in order', async () => {
      const owner = await device();
      const site = siteRecord();
      const invalid = diveRecord(site.id, { participation: { maxDepthM: -1 } });
      const orphan = diveRecord(uuidV7());
      const dive = diveRecord(site.id);

      const { results } = await push(owner, [
        { kind: 'site', record: site },
        { kind: 'dive', record: invalid },
        { kind: 'dive', record: orphan },
        { kind: 'dive-delete', id: 'not-a-uuid', baseUpdatedAt: syncInstantAt(new Date()) },
        { kind: 'dive', record: dive },
      ]);

      expect(results).toEqual([
        { status: 'applied', id: site.id, updatedAt: anyString },
        {
          status: 'invalid',
          id: invalid.event.id,
          fieldErrors: { 'changes.1.record.participation.maxDepthM': ['min'] },
        },
        { status: 'failed', id: orphan.event.id, code: 'invalid-reference' },
        { status: 'invalid', id: null, fieldErrors: { 'changes.3.id': ['uuid'] } },
        { status: 'applied', id: dive.event.id, updatedAt: anyString },
      ]);
      expect(await dataSource.manager.countBy(DiveEvent, { creatorId: owner.diver.id })).toBe(1);
    });

    it('4 conflict: a PUT web after the pull: rejected with the server state, nothing written', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner);
      await web(owner, 'put', `/api/dives/${dive.event.id}`)
        .send(webDive({ ...dive, participation: { ...dive.participation, notes: 'web' } }))
        .expect(200);
      const before = await diveInstants(dive.event.id);

      const { results } = await push(owner, [
        {
          kind: 'dive',
          record: {
            ...dive,
            participation: { ...dive.participation, durationMin: 40 },
            baseUpdatedAt: base,
          },
        },
      ]);

      expect(results[0]).toEqual({
        status: 'rejected',
        id: dive.event.id,
        reason: 'conflict',
        current: {
          kind: 'dive',
          event: expect.objectContaining({
            id: dive.event.id,
            updatedAt: before.event,
            deletedAt: null,
          }) as unknown,
          participation: expect.objectContaining({
            eventId: dive.event.id,
            notes: 'web',
            durationMin: dive.participation.durationMin,
            updatedAt: before.participation,
            deletedAt: null,
          }) as unknown,
        },
      });
      expect(await diveInstants(dive.event.id)).toEqual(before);
    });

    it('4 conflict: a base one microsecond before the server instant is a conflict; the base itself applies', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner);
      const edited = { ...dive, participation: { ...dive.participation, durationMin: 40 } };

      const early = await push(owner, [
        { kind: 'dive', record: { ...edited, baseUpdatedAt: shiftSyncInstant(base, -1n) } },
      ]);
      const exact = await push(owner, [
        { kind: 'dive', record: { ...edited, baseUpdatedAt: base } },
      ]);

      expect(early.results[0]).toMatchObject({ status: 'rejected', reason: 'conflict' });
      expect(exact.results[0]).toEqual({
        status: 'applied',
        id: dive.event.id,
        updatedAt: await diveBase(owner, dive.event.id),
      });
      expect(
        await dataSource.manager.findOneByOrFail(DiveParticipation, {
          diveEventId: dive.event.id,
        }),
      ).toMatchObject({ durationMin: 40 });
    });

    it('4 conflict: a creation replayed identical without base: applied, unchanged; different: conflict', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner);
      const before = await diveInstants(dive.event.id);

      const same = await push(owner, [{ kind: 'dive', record: dive }]);
      const different = await push(owner, [
        {
          kind: 'dive',
          record: { ...dive, participation: { ...dive.participation, notes: 'other' } },
        },
      ]);

      expect(same.results).toEqual([{ status: 'applied', id: dive.event.id, updatedAt: base }]);
      expect(different.results[0]).toMatchObject({
        status: 'rejected',
        id: dive.event.id,
        reason: 'conflict',
        current: { kind: 'dive', participation: { notes: null } },
      });
      expect(await diveInstants(dive.event.id)).toEqual(before);
    });

    describe('4 conflict: a buddy level is part of the content (D-21)', () => {
      /** A dive pushed with an existing contact at N2, its level unchanged by the dive. */
      async function diveWithContact() {
        const owner = await device();
        const n2 = await fixtures.levelId('N2');
        const contact = await fixtures.buddy(owner.diver.id, { certificationLevelId: n2 });
        const member = (levelCode: string | null) => ({
          id: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
          levelCode,
          isNew: false,
        });
        const pushed = await pushedDive(owner, { buddies: [member(null)] });
        const withLevel = (levelCode: string, baseUpdatedAt: string | null): SyncDiveWrite => ({
          ...pushed.dive,
          buddies: [member(levelCode)],
          baseUpdatedAt,
        });
        return { owner, contact, n2, withLevel, ...pushed };
      }

      async function contactState(id: string) {
        const { certificationLevelId } = await dataSource.manager.findOneByOrFail(Buddy, { id });
        return { certificationLevelId, updatedAt: await fixtures.updatedAt(Buddy, id) };
      }

      it('a replay naming the level the contact has: applied with the server instant, nothing rewritten', async () => {
        const { owner, contact, withLevel, dive, base } = await diveWithContact();
        const before = {
          dive: await diveInstants(dive.event.id),
          contact: await contactState(contact.id),
        };

        const { results } = await push(owner, [
          { kind: 'dive', record: withLevel('N2', null) },
          { kind: 'dive', record: withLevel('N2', shiftSyncInstant(base, -1n)) },
        ]);

        expect(results).toEqual([
          { status: 'applied', id: dive.event.id, updatedAt: base },
          { status: 'applied', id: dive.event.id, updatedAt: base },
        ]);
        expect({
          dive: await diveInstants(dive.event.id),
          contact: await contactState(contact.id),
        }).toEqual(before);
      });

      it('the same content with another level on an older or no base: conflict, the contact unchanged', async () => {
        const { owner, contact, withLevel, dive, base } = await diveWithContact();
        const before = {
          dive: await diveInstants(dive.event.id),
          contact: await contactState(contact.id),
        };

        const { results } = await push(owner, [
          { kind: 'dive', record: withLevel('N3', null) },
          { kind: 'dive', record: withLevel('N3', shiftSyncInstant(base, -1n)) },
        ]);

        expect(results.map((result) => result.status === 'rejected' && result.reason)).toEqual([
          'conflict',
          'conflict',
        ]);
        expect({
          dive: await diveInstants(dive.event.id),
          contact: await contactState(contact.id),
        }).toEqual(before);
      });

      it('another level on the up-to-date base: applied, the contact gets the level', async () => {
        const { owner, contact, withLevel, base } = await diveWithContact();
        const n3 = await fixtures.levelId('N3');

        const { results } = await push(owner, [{ kind: 'dive', record: withLevel('N3', base) }]);

        expect(results[0]?.status).toBe('applied');
        expect((await contactState(contact.id)).certificationLevelId).toBe(n3);
      });

      it('two offline dives naming the same new contact: the level of the last one is kept, replays included', async () => {
        const owner = await device();
        const { dive } = await pushedDive(owner);
        const nadia = {
          id: uuidV7(),
          firstName: 'Nadia',
          lastName: 'Benali',
          levelCode: null,
          isNew: true,
        };
        const records = [nadia, { ...nadia, levelCode: 'N3' }].map((member) => {
          const eventId = uuidV7();
          return { ...dive, event: { ...dive.event, id: eventId }, buddies: [member] };
        });
        const changes = records.map((record) => ({ kind: 'dive' as const, record }));

        const first = await push(owner, changes);
        const created = await contactState(nadia.id);
        const replayed = await push(owner, changes);

        expect(first.results.map(({ status }) => status)).toEqual(['applied', 'applied']);
        expect(created.certificationLevelId).toBe(await fixtures.levelId('N3'));
        expect(replayed.results).toEqual(first.results);
        expect(await contactState(nadia.id)).toEqual(created);
      });

      it('a web creation replayed with another level: 409 identifier-conflict; with the same: replayed', async () => {
        const { owner, contact, n2, withLevel, dive } = await diveWithContact();
        const before = await contactState(contact.id);

        const conflict = await web(owner, 'post', '/api/dives')
          .send(webDive(withLevel('N3', null)))
          .expect(409);
        await web(owner, 'post', '/api/dives')
          .send(webDive(withLevel('N2', null)))
          .expect(200);

        expect(conflict.body).toEqual<ApiDomainErrorResponse>({
          statusCode: 409,
          code: 'identifier-conflict',
        });
        expect(await contactState(contact.id)).toEqual(before);
        expect(before.certificationLevelId).toBe(n2);
        expect(await dataSource.manager.countBy(DiveEvent, { id: dive.event.id })).toBe(1);
      });
    });

    it('5 tombstone: deleted on the web, then a modification pushed: stale-restore, minimal tombstones, unchanged', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner, {
        participation: { notes: 'secret health notes' },
      });
      await web(owner, 'delete', `/api/dives/${dive.event.id}`).expect(204);
      const tombstones = await diveInstants(dive.event.id);

      const { results } = await push(owner, [
        {
          kind: 'dive',
          record: { ...dive, participation: { ...dive.participation, durationMin: 40 } },
        },
        {
          kind: 'dive',
          record: {
            ...dive,
            participation: { ...dive.participation, durationMin: 40 },
            baseUpdatedAt: base,
          },
        },
      ]);

      const rejected: SyncPushResult = {
        status: 'rejected',
        id: dive.event.id,
        reason: 'stale-restore',
        current: {
          kind: 'dive',
          event: { id: dive.event.id, updatedAt: tombstones.event, deletedAt: anyString as string },
          participation: {
            id: anyString as string,
            updatedAt: tombstones.participation,
            deletedAt: anyString as string,
          },
        },
      };
      expect(results).toEqual([rejected, rejected]);
      expect(JSON.stringify(results)).not.toContain('secret health notes');
      expect(await diveInstants(dive.event.id)).toEqual(tombstones);
    });

    it('5 tombstone: a write based on the deletion itself restores the dive', async () => {
      const owner = await device();
      const { dive } = await pushedDive(owner);
      await web(owner, 'delete', `/api/dives/${dive.event.id}`).expect(204);
      const seen = await diveBase(owner, dive.event.id);

      const { results } = await push(owner, [
        { kind: 'dive', record: { ...dive, baseUpdatedAt: seen } },
      ]);

      expect(results[0]).toEqual({
        status: 'applied',
        id: dive.event.id,
        updatedAt: await diveBase(owner, dive.event.id),
      });
      expect(
        await dataSource.manager.findOneByOrFail(DiveEvent, { id: dive.event.id }),
      ).toMatchObject({ deletedAt: null });
    });

    it('6 horizon: within 90 days the batch runs; a second older than 90 days: 409, nothing applied', async () => {
      const owner = await device();
      const site = siteRecord();

      const recent = await push(
        owner,
        [{ kind: 'site', record: siteRecord() }],
        syncInstantAt(new Date(Date.now() - 89 * DAY_MS)),
      );
      const response = await rawPush(owner, {
        protocolVersion: 1,
        lastPulledAt: syncInstantAt(new Date(Date.now() - 90 * DAY_MS - 1_000)),
        changes: [
          { kind: 'site', record: site },
          { kind: 'dive', record: diveRecord(site.id) },
        ],
      }).expect(409);

      expect(recent.results[0]).toMatchObject({ status: 'applied' });
      expect(response.body).toEqual({ statusCode: 409, code: 'full-sync-required' });
      expect(response.headers['cache-control']).toBe('no-store');
      expect(await dataSource.manager.existsBy(DiveSite, { id: site.id })).toBe(false);
    });

    it('9 sessions revoked during a batch (logout-all): the batch completes, the next push gets 401', async () => {
      const owner = await device();
      const first = siteRecord();
      const second = siteRecord();
      const sites = app.get(DiveSitesService);
      const upsertIn = sites.upsertIn.bind(sites);
      const spy = jest
        .spyOn(sites, 'upsertIn')
        .mockImplementationOnce(async (manager, diverId, write) => {
          await app.get(SessionService).revokeAll(owner.accountId);
          return upsertIn(manager, diverId, write);
        });

      try {
        const { results } = await push(owner, [
          { kind: 'site', record: first },
          { kind: 'site', record: second },
        ]);

        expect(results.map(({ status }) => status)).toEqual(['applied', 'applied']);
      } finally {
        spy.mockRestore();
      }
      const replay = await rawPush(owner, {
        protocolVersion: 1,
        lastPulledAt: syncInstantAt(new Date()),
        changes: [{ kind: 'site', record: siteRecord() }],
      }).expect(401);

      expect(replay.body).toEqual({ statusCode: 401, code: 'unauthenticated' });
      expect(await dataSource.manager.countBy(DiveSite, { ownerId: owner.diver.id })).toBe(2);
    });

    it('11 client outdated: protocolVersion 2 on a valid batch: 409 client-outdated, nothing applied', async () => {
      const owner = await device();
      const site = siteRecord();

      const response = await rawPush(owner, {
        protocolVersion: 2,
        lastPulledAt: syncInstantAt(new Date()),
        changes: [{ kind: 'site', record: site }],
      }).expect(409);

      expect(response.body).toEqual({ statusCode: 409, code: 'client-outdated' });
      expect(await dataSource.manager.existsBy(DiveSite, { id: site.id })).toBe(false);
    });
  });

  describe('§7.1 matrix: A pushes the ids of B', () => {
    const B_MARKER = 'Bravoprivate';

    /** B's rows: a live site, a contact, a live dive, a deleted dive and a merged site. */
    async function worldOfB() {
      const b = await device();
      const buddyId = uuidV7();
      const live = await pushedDive(b, {
        participation: { notes: `${B_MARKER} notes` },
        buddies: [
          { id: buddyId, firstName: 'Bravo', lastName: B_MARKER, levelCode: 'N1', isNew: true },
        ],
      });
      const deleted = await pushedDive(b);
      await push(b, [
        { kind: 'dive-delete', id: deleted.dive.event.id, baseUpdatedAt: deleted.base },
      ]);
      const merged = siteRecord({ name: `${B_MARKER} merged` });
      await push(b, [{ kind: 'site', record: merged }]);
      await web(b, 'post', `/api/sites/${merged.id}/merge`)
        .send({ targetId: live.site.id })
        .expect(200);
      return { b, buddyId, live, deleted, merged };
    }

    /** Every instant of B's rows, at the microsecond. */
    async function instantsOfB(world: Awaited<ReturnType<typeof worldOfB>>) {
      return {
        site: await fixtures.updatedAt(DiveSite, world.live.site.id),
        merged: await fixtures.updatedAt(DiveSite, world.merged.id),
        buddy: await fixtures.updatedAt(Buddy, world.buddyId),
        live: await diveInstants(world.live.dive.event.id),
        deleted: await diveInstants(world.deleted.dive.event.id),
      };
    }

    it('creations and updates under B’s ids, of every kind: failed identifier-conflict, B unchanged', async () => {
      const world = await worldOfB();
      const a = await device();
      const before = await instantsOfB(world);
      const ownSite = siteRecord();
      await push(a, [{ kind: 'site', record: ownSite }]);
      const siteBase = await fixtures.updatedAt(DiveSite, world.live.site.id);

      const { results } = await push(a, [
        { kind: 'site', record: { ...world.live.site, name: 'Taken' } },
        { kind: 'site', record: { ...world.live.site, name: 'Taken', baseUpdatedAt: siteBase } },
        { kind: 'site', record: { ...world.merged, baseUpdatedAt: before.merged } },
        { kind: 'dive', record: onSite(world.live.dive, ownSite.id) },
        {
          kind: 'dive',
          record: { ...onSite(world.live.dive, ownSite.id), baseUpdatedAt: world.live.base },
        },
        {
          kind: 'dive',
          record: onSite(world.deleted.dive, ownSite.id),
        },
      ]);

      const ids = [
        world.live.site.id,
        world.live.site.id,
        world.merged.id,
        world.live.dive.event.id,
        world.live.dive.event.id,
        world.deleted.dive.event.id,
      ];
      expect(results).toEqual(
        ids.map((id) => ({ status: 'failed', id, code: 'identifier-conflict' })),
      );
      expect(await instantsOfB(world)).toEqual(before);
      expect(
        await dataSource.manager.findOneByOrFail(DiveSite, { id: world.live.site.id }),
      ).toMatchObject({ ownerId: world.b.diver.id, name: world.live.site.name });
      expect(JSON.stringify(results)).not.toContain(B_MARKER);
    });

    it('a dive of A on B’s site or with B’s contact: failed invalid-reference, B unchanged', async () => {
      const world = await worldOfB();
      const a = await device();
      const before = await instantsOfB(world);
      const ownSite = siteRecord();
      await push(a, [{ kind: 'site', record: ownSite }]);
      const contact = (values: Partial<SyncDiveWrite['buddies'][number]>) => ({
        buddies: [
          {
            id: world.buddyId,
            firstName: 'Bravo',
            lastName: 'Taken',
            levelCode: null,
            isNew: false,
            ...values,
          },
        ],
      });
      const dives = [
        diveRecord(world.live.site.id),
        diveRecord(world.live.site.id, { site: { isNew: true, name: 'Taken' } }),
        diveRecord(world.merged.id),
        diveRecord(ownSite.id, contact({})),
        diveRecord(ownSite.id, contact({ levelCode: 'N3' })),
        diveRecord(ownSite.id, contact({ isNew: true })),
      ];

      const { results } = await push(
        a,
        dives.map((record) => ({ kind: 'dive', record })),
      );

      expect(results).toEqual(
        dives.map(({ event }) => ({ status: 'failed', id: event.id, code: 'invalid-reference' })),
      );
      expect(await instantsOfB(world)).toEqual(before);
      expect(await dataSource.manager.findOneByOrFail(Buddy, { id: world.buddyId })).toMatchObject({
        ownerId: world.b.diver.id,
        lastName: B_MARKER,
        certificationLevelId: await fixtures.levelId('N1'),
      });
      expect(await dataSource.manager.countBy(DiveEvent, { creatorId: a.diver.id })).toBe(0);
    });

    it('dive-delete of B’s dives: failed not-found, the same answer as an unknown id; B’s dive alive', async () => {
      const world = await worldOfB();
      const a = await device();
      const before = await instantsOfB(world);
      const unknown = uuidV7();

      const { results } = await push(a, [
        { kind: 'dive-delete', id: world.live.dive.event.id, baseUpdatedAt: world.live.base },
        {
          kind: 'dive-delete',
          id: world.live.dive.event.id,
          baseUpdatedAt: syncInstantAt(new Date(Date.now() + DAY_MS)),
        },
        // As a device without a base asks (`NEVER_SERVED`): B's version is not told.
        {
          kind: 'dive-delete',
          id: world.live.dive.event.id,
          baseUpdatedAt: '1970-01-01T00:00:00.000000Z',
        },
        { kind: 'dive-delete', id: world.deleted.dive.event.id, baseUpdatedAt: world.deleted.base },
        { kind: 'dive-delete', id: unknown, baseUpdatedAt: world.live.base },
      ]);

      expect(results).toEqual(
        [
          world.live.dive.event.id,
          world.live.dive.event.id,
          world.live.dive.event.id,
          world.deleted.dive.event.id,
          unknown,
        ].map((id) => ({ status: 'failed', id, code: 'not-found' })),
      );
      expect(await instantsOfB(world)).toEqual(before);
      expect(
        await dataSource.manager.findOneByOrFail(DiveEvent, { id: world.live.dive.event.id }),
      ).toMatchObject({ deletedAt: null });
    });

    it('a rejected record of A never carries B’s data in its current', async () => {
      const world = await worldOfB();
      const a = await device();
      const own = await pushedDive(a);
      await web(a, 'put', `/api/dives/${own.dive.event.id}`)
        .send(webDive({ ...own.dive, participation: { ...own.dive.participation, notes: 'A' } }))
        .expect(200);

      const { results } = await push(a, [
        // A's own dive, changed since the base, sent onto B's site: the conflict answers A's row.
        {
          kind: 'dive',
          record: { ...onSite(own.dive, world.live.site.id), baseUpdatedAt: own.base },
        },
        { kind: 'dive', record: { ...own.dive, baseUpdatedAt: own.base } },
      ]);

      for (const result of results) {
        expect(result).toMatchObject({
          status: 'rejected',
          id: own.dive.event.id,
          reason: 'conflict',
          current: {
            kind: 'dive',
            event: { id: own.dive.event.id, siteId: own.site.id },
            participation: { notes: 'A' },
          },
        });
      }
      expect(JSON.stringify(results)).not.toContain(B_MARKER);
      expect(JSON.stringify(results)).not.toContain(world.live.site.id);
      expect(JSON.stringify(results)).not.toContain(world.b.diver.id);
    });
  });

  describe('sites', () => {
    it('a merged site: rejected merged, its tombstone naming the target; the tombstone unchanged', async () => {
      const owner = await device();
      const source = siteRecord({ name: 'Source' });
      const target = siteRecord({ name: 'Target' });
      await push(owner, [
        { kind: 'site', record: source },
        { kind: 'site', record: target },
      ]);
      const base = await fixtures.updatedAt(DiveSite, source.id);
      await web(owner, 'post', `/api/sites/${source.id}/merge`)
        .send({ targetId: target.id })
        .expect(200);
      const tombstone = await fixtures.updatedAt(DiveSite, source.id);
      const upserts = spyUpserts();

      try {
        const { results } = await push(owner, [
          { kind: 'site', record: { ...source, name: 'Renamed', baseUpdatedAt: base } },
          { kind: 'site', record: { ...source, baseUpdatedAt: tombstone } },
          { kind: 'site', record: source },
        ]);

        const merged: SyncPushResult = {
          status: 'rejected',
          id: source.id,
          reason: 'merged',
          current: {
            kind: 'site',
            row: {
              id: source.id,
              updatedAt: tombstone,
              deletedAt: anyString as string,
              mergedIntoId: target.id,
            },
          },
        };
        expect(results).toEqual([merged, merged, merged]);
        expect(upserts.sites).not.toHaveBeenCalled();
      } finally {
        upserts.restore();
      }
      expect(await fixtures.updatedAt(DiveSite, source.id)).toBe(tombstone);
    });

    it('conflict: changed on the web since the base: rejected with the live row; with the new base: applied', async () => {
      const owner = await device();
      const site = siteRecord();
      const { results: created } = await push(owner, [{ kind: 'site', record: site }]);
      const base = appliedAt(created[0]);
      await web(owner, 'put', `/api/sites/${site.id}`)
        .send(webSite(site, { accessNotes: 'web' }))
        .expect(200);
      const changed = await fixtures.updatedAt(DiveSite, site.id);

      const stale = await push(owner, [
        { kind: 'site', record: { ...site, depthMaxM: 40, baseUpdatedAt: base } },
      ]);
      const fresh = await push(owner, [
        { kind: 'site', record: { ...site, depthMaxM: 40, baseUpdatedAt: changed } },
      ]);

      expect(stale.results[0]).toEqual({
        status: 'rejected',
        id: site.id,
        reason: 'conflict',
        current: {
          kind: 'site',
          row: expect.objectContaining({
            id: site.id,
            accessNotes: 'web',
            depthMaxM: site.depthMaxM,
            updatedAt: changed,
            deletedAt: null,
          }) as unknown,
        },
      });
      expect(fresh.results[0]).toEqual({
        status: 'applied',
        id: site.id,
        updatedAt: await fixtures.updatedAt(DiveSite, site.id),
      });
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: site.id })).toMatchObject({
        depthMaxM: 40,
        accessNotes: site.accessNotes,
      });
    });

    it('replay: the same creation without base: applied, unchanged; another content: conflict', async () => {
      const owner = await device();
      const site = siteRecord();
      const { results: created } = await push(owner, [{ kind: 'site', record: site }]);
      const base = appliedAt(created[0]);

      const { results } = await push(owner, [
        { kind: 'site', record: site },
        { kind: 'site', record: { ...site, name: 'Another' } },
      ]);

      expect(results[0]).toEqual({ status: 'applied', id: site.id, updatedAt: base });
      expect(results[1]).toMatchObject({
        status: 'rejected',
        reason: 'conflict',
        current: { kind: 'site', row: { name: site.name, updatedAt: base } },
      });
      expect(await fixtures.updatedAt(DiveSite, site.id)).toBe(base);
    });

    it('stale-restore: deleted on the web, a write on an older base: rejected, the tombstone unchanged', async () => {
      const owner = await device();
      const site = siteRecord();
      const { results: created } = await push(owner, [{ kind: 'site', record: site }]);
      const base = appliedAt(created[0]);
      await web(owner, 'delete', `/api/sites/${site.id}`).expect(204);
      const tombstone = await fixtures.updatedAt(DiveSite, site.id);

      const { results } = await push(owner, [
        { kind: 'site', record: { ...site, name: 'Renamed', baseUpdatedAt: base } },
        { kind: 'site', record: { ...site, name: 'Renamed' } },
      ]);

      const rejected: SyncPushResult = {
        status: 'rejected',
        id: site.id,
        reason: 'stale-restore',
        current: {
          kind: 'site',
          row: {
            id: site.id,
            updatedAt: tombstone,
            deletedAt: anyString as string,
            mergedIntoId: null,
          },
        },
      };
      expect(results).toEqual([rejected, rejected]);
      expect(await fixtures.updatedAt(DiveSite, site.id)).toBe(tombstone);

      // Based on the deletion itself: the client saw it, its write restores the site.
      const restored = await push(owner, [
        { kind: 'site', record: { ...site, name: 'Renamed', baseUpdatedAt: tombstone } },
      ]);
      expect(restored.results[0]).toMatchObject({ status: 'applied' });
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: site.id })).toMatchObject({
        name: 'Renamed',
        deletedAt: null,
      });
    });

    it('ids: a creation needs a UUIDv7; a v4 id the server knows is updated; the origin is kept (RG-34)', async () => {
      const owner = await device();
      const known = await fixtures.site(owner.diver.id, { createdVia: 'quick' });
      const base = await fixtures.updatedAt(DiveSite, known.id);
      const created = siteRecord({ id: randomUUID() });

      const { results } = await push(owner, [
        { kind: 'site', record: created },
        {
          kind: 'site',
          record: siteRecord({
            id: known.id,
            name: 'Renamed',
            createdVia: 'full',
            baseUpdatedAt: base,
          }),
        },
        { kind: 'site', record: siteRecord({ id: created.id.toUpperCase() }) },
      ]);

      expect(results).toEqual([
        { status: 'invalid', id: created.id, fieldErrors: { 'changes.0.record.id': ['uuid-v7'] } },
        {
          status: 'applied',
          id: known.id,
          updatedAt: await fixtures.updatedAt(DiveSite, known.id),
        },
        {
          status: 'invalid',
          id: created.id.toUpperCase(),
          fieldErrors: { 'changes.2.record.id': ['uuid-v7'] },
        },
      ]);
      expect(await dataSource.manager.findOneByOrFail(DiveSite, { id: known.id })).toMatchObject({
        name: 'Renamed',
        createdVia: 'quick',
      });
      expect(await dataSource.manager.existsBy(DiveSite, { id: created.id })).toBe(false);
    });
  });

  describe('no push path rewrites a tombstone (ARCHITECTURE §11)', () => {
    it('a dive-delete replayed on a deleted dive: applied, its rows unchanged at the microsecond', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner);
      const deletion: SyncChange = { kind: 'dive-delete', id: dive.event.id, baseUpdatedAt: base };
      const { results: deleted } = await push(owner, [deletion]);
      const tombstones = await diveInstants(dive.event.id);
      const upserts = spyUpserts();

      try {
        const { results } = await push(owner, [
          deletion,
          { ...deletion, baseUpdatedAt: shiftSyncInstant(base, -1_000_000n) },
          { ...deletion, baseUpdatedAt: tombstones.event },
        ]);

        expect(results).toEqual([deleted[0], deleted[0], deleted[0]]);
        expect(appliedAt(deleted[0])).toBe(
          [tombstones.event, tombstones.participation].sort().at(-1),
        );
        expect(upserts.buddies).not.toHaveBeenCalled();
        expect(upserts.sites).not.toHaveBeenCalled();
      } finally {
        upserts.restore();
      }
      expect(await diveInstants(dive.event.id)).toEqual(tombstones);
    });

    it('a dive-delete changed since its base: rejected conflict, the dive alive and unchanged', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner);
      await web(owner, 'put', `/api/dives/${dive.event.id}`)
        .send(webDive({ ...dive, participation: { ...dive.participation, notes: 'web' } }))
        .expect(200);
      const before = await diveInstants(dive.event.id);

      const { results } = await push(owner, [
        { kind: 'dive-delete', id: dive.event.id, baseUpdatedAt: base },
      ]);

      expect(results[0]).toMatchObject({
        status: 'rejected',
        reason: 'conflict',
        current: { kind: 'dive', participation: { notes: 'web', deletedAt: null } },
      });
      expect(await diveInstants(dive.event.id)).toEqual(before);
    });

    it('a dive-delete by a device that never had a base: the dive to build on, or not-found', async () => {
      const owner = await device();
      const { dive } = await pushedDive(owner);
      const unknown = uuidV7();
      // `NEVER_SERVED` of the client (`recordDiveDelete`).
      const baseUpdatedAt = '1970-01-01T00:00:00.000000Z';

      const { results } = await push(owner, [
        { kind: 'dive-delete', id: dive.event.id, baseUpdatedAt },
        { kind: 'dive-delete', id: unknown, baseUpdatedAt },
      ]);

      expect(results).toEqual([
        expect.objectContaining({
          status: 'rejected',
          reason: 'conflict',
          current: expect.objectContaining({ kind: 'dive' }) as unknown,
        }),
        { status: 'failed', id: unknown, code: 'not-found' },
      ]);
    });

    it('a stale restore of a dive with a deleted contact: rejected, the contact’s tombstone unchanged', async () => {
      const owner = await device();
      const contact = await fixtures.buddy(owner.diver.id);
      const member = {
        id: contact.id,
        firstName: contact.firstName,
        lastName: contact.lastName,
        levelCode: 'N3',
        isNew: false,
      };
      const { dive } = await pushedDive(owner);
      await web(owner, 'delete', `/api/dives/${dive.event.id}`).expect(204);
      await dataSource.manager.update(Buddy, { id: contact.id }, { deletedAt: new Date() });
      const before = {
        dive: await diveInstants(dive.event.id),
        contact: await fixtures.updatedAt(Buddy, contact.id),
      };
      const upserts = spyUpserts();

      try {
        const { results } = await push(owner, [
          { kind: 'dive', record: { ...dive, buddies: [member] } },
        ]);

        expect(results[0]).toMatchObject({ status: 'rejected', reason: 'stale-restore' });
        expect(upserts.buddies).not.toHaveBeenCalled();
      } finally {
        upserts.restore();
      }
      expect({
        dive: await diveInstants(dive.event.id),
        contact: await fixtures.updatedAt(Buddy, contact.id),
      }).toEqual(before);
      expect(await dataSource.manager.findOneByOrFail(Buddy, { id: contact.id })).toMatchObject({
        certificationLevelId: null,
      });
    });

    it.each(['push', 'web PUT'] as const)(
      '%s: a deleted contact whose level changes is restored live with it, never written as a tombstone',
      async (channel) => {
        const owner = await device();
        const { dive, base } = await pushedDive(owner);
        const contact = await fixtures.buddy(owner.diver.id, { deletedAt: new Date() });
        const tombstone = await fixtures.updatedAt(Buddy, contact.id);
        const edited: SyncDiveWrite = {
          ...dive,
          buddies: [
            {
              id: contact.id,
              firstName: contact.firstName,
              lastName: contact.lastName,
              levelCode: 'N3',
              isNew: false,
            },
          ],
          baseUpdatedAt: base,
        };
        const upserts = spyUpserts();

        try {
          if (channel === 'push') {
            const { results } = await push(owner, [{ kind: 'dive', record: edited }]);
            expect(results[0]).toMatchObject({ status: 'applied' });
          } else {
            await web(owner, 'put', `/api/dives/${dive.event.id}`)
              .send(webDive(edited))
              .expect(200);
          }

          expect(upserts.buddies).toHaveBeenCalledWith(
            expect.anything(),
            owner.diver.id,
            expect.objectContaining({ id: contact.id, deleted: false }),
          );
          await upserts.expectNoTombstoneWritten();
        } finally {
          upserts.restore();
        }
        expect(await dataSource.manager.findOneByOrFail(Buddy, { id: contact.id })).toMatchObject({
          deletedAt: null,
          certificationLevelId: await fixtures.levelId('N3'),
        });
        expect(await fixtures.updatedAt(Buddy, contact.id)).not.toBe(tombstone);
      },
    );
  });

  describe('the web PUT stays last write wins (D-25)', () => {
    it('a PUT whose base predates a push still applies', async () => {
      const owner = await device();
      const { dive, base } = await pushedDive(owner);
      await push(owner, [
        {
          kind: 'dive',
          record: {
            ...dive,
            participation: { ...dive.participation, notes: 'mobile' },
            baseUpdatedAt: base,
          },
        },
      ]);

      await web(owner, 'put', `/api/dives/${dive.event.id}`)
        .send(
          webDive(
            { ...dive, participation: { ...dive.participation, notes: 'web' } },
            '2020-01-01T00:00:00.000Z',
          ),
        )
        .expect(200);

      expect(
        await dataSource.manager.findOneByOrFail(DiveParticipation, {
          diveEventId: dive.event.id,
        }),
      ).toMatchObject({ notes: 'web' });
    });
  });
});
