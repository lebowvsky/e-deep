import type { SyncRecordFailureCode } from '@e-deep/shared';
import type { DataSource, EntityManager } from 'typeorm';
import { diveWriteRequest } from '../../../test/support/dive-write-request';
import { asDiverId } from '../../common/auth/diver-id';
import {
  BuddyLinkConflictError,
  DomainError,
  DuplicateObservationError,
  FullSyncRequiredError,
  IdentifierConflictError,
  InactiveCertificationLevelError,
  InvalidReferenceError,
  MergeIntoSelfError,
  ShareUnavailableError,
  SiteInUseError,
  TooManyObservationsError,
  UnsupportedContractValueError,
} from '../../common/errors/domain-errors';
import { toSyncInstant, type SyncInstant } from '../../common/sync/sync-instant';
import type { DiveSitesService } from '../dive-sites/dive-sites.service';
import type { DiveWriteService } from '../dives/dive-write.service';
import type { DivesService } from '../dives/dives.service';
import type { SyncPushBatch, UncheckedChange } from './sync-push-request';
import { SyncPushService } from './sync-push.service';

// The orchestration of the push without database: the horizon once per batch, one transaction per
// record, the mapping of business refusals to `failed`, and the validation of each record (paths
// prefixed). The decisions on rows are covered by `test/db/sync-push.db-spec.ts`.

const DIVER_ID = asDiverId('01900000-0000-7000-8000-000000000001');
const DIVE_ID = '01900000-0000-7000-8000-0000000000b1';
const SERVER_TIME = '2026-12-18T10:00:00.123456Z';
const BASE = '2026-12-18T09:00:00.000001Z';
/** Planted in refused values: no result may echo it (D-26). */
const MARKER = 'zq-echo-marker';

function setup() {
  const manager = {} as EntityManager;
  const dataSource = {
    query: jest.fn().mockResolvedValue([{ server_time: SERVER_TIME }]),
    transaction: jest.fn((run: (m: EntityManager) => Promise<unknown>) => run(manager)),
  };
  const sites = { upsertIn: jest.fn(), readSyncedSiteIn: jest.fn() };
  const dives = {
    findDiveForWriteIn: jest.fn().mockResolvedValue({ status: 'absent' }),
    readDiveUpdatedAtIn: jest.fn(),
    readSyncedDiveIn: jest.fn(),
    tombstoneDiveIn: jest.fn(),
  };
  const diveWrites = { writeIn: jest.fn() };
  const service = new SyncPushService(
    dataSource as unknown as DataSource,
    { purgeHorizonDays: 90 },
    sites as unknown as DiveSitesService,
    dives as unknown as DivesService,
    diveWrites as unknown as DiveWriteService,
  );
  return { service, dataSource, dives, diveWrites };
}

function batch(
  changes: readonly UncheckedChange[],
  lastPulledAt: SyncInstant = toSyncInstant(SERVER_TIME),
): SyncPushBatch {
  return { lastPulledAt, changes };
}

const deletion = (id: unknown = DIVE_ID, baseUpdatedAt: unknown = BASE): UncheckedChange => ({
  kind: 'dive-delete',
  fields: { id, baseUpdatedAt },
});

describe('SyncPushService', () => {
  describe('purge horizon (D-12 d), once per batch', () => {
    it('lastPulledAt before the horizon: full-sync-required, no record run', async () => {
      const { service, dataSource } = setup();

      await expect(
        service.push(DIVER_ID, batch([deletion()], toSyncInstant('2026-09-19T10:00:00.122999Z'))),
      ).rejects.toThrow(FullSyncRequiredError);
      expect(dataSource.query).toHaveBeenCalledTimes(1);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('lastPulledAt on the horizon: the records run, serverTime is the server’s', async () => {
      const { service, dataSource } = setup();

      const response = await service.push(
        DIVER_ID,
        batch([deletion(), deletion()], toSyncInstant('2026-09-19T10:00:00.123000Z')),
      );

      expect(response.serverTime).toBe(SERVER_TIME);
      expect(dataSource.transaction).toHaveBeenCalledTimes(2);
    });
  });

  describe('business refusals → failed (SyncRecordFailureCode)', () => {
    it.each<[SyncRecordFailureCode, DomainError]>([
      ['identifier-conflict', new IdentifierConflictError()],
      ['invalid-reference', new InvalidReferenceError()],
      ['inactive-certification-level', new InactiveCertificationLevelError()],
      ['buddy-link-conflict', new BuddyLinkConflictError()],
      ['duplicate-observation', new DuplicateObservationError()],
      ['too-many-observations', new TooManyObservationsError()],
      ['unsupported-contract-value', new UnsupportedContractValueError()],
    ])('%s: failed with its code, the next records still run', async (code, error) => {
      const { service, dives } = setup();
      dives.findDiveForWriteIn.mockRejectedValueOnce(error);

      const { results } = await service.push(DIVER_ID, batch([deletion(), deletion()]));

      expect(results).toStrictEqual([
        { status: 'failed', id: DIVE_ID, code },
        { status: 'failed', id: DIVE_ID, code: 'not-found' },
      ]);
    });

    it.each<[string, Error]>([
      ['site-in-use', new SiteInUseError()],
      ['merge-into-self', new MergeIntoSelfError()],
      ['share-unavailable', new ShareUnavailableError()],
      ['full-sync-required', new FullSyncRequiredError()],
      ['a programming error', new Error('boom')],
    ])('%s: rethrown (a 500 or its own answer), never a failed result', async (_case, error) => {
      const { service, dives } = setup();
      dives.findDiveForWriteIn.mockRejectedValueOnce(error);

      await expect(service.push(DIVER_ID, batch([deletion(), deletion()]))).rejects.toBe(error);
      expect(dives.findDiveForWriteIn).toHaveBeenCalledTimes(1);
    });
  });

  describe('validation of each record', () => {
    it('a malformed dive-delete: invalid with paths prefixed by the change, not a 400', async () => {
      const { service, dataSource } = setup();

      const { results } = await service.push(
        DIVER_ID,
        batch([deletion(), deletion(MARKER, '2026-12-18T09:00:00Z'), deletion(DIVE_ID, null)]),
      );

      expect(results).toStrictEqual([
        { status: 'failed', id: DIVE_ID, code: 'not-found' },
        {
          status: 'invalid',
          id: null,
          fieldErrors: { 'changes.1.id': ['uuid'], 'changes.1.baseUpdatedAt': ['sync-instant'] },
        },
        {
          status: 'invalid',
          id: DIVE_ID,
          fieldErrors: { 'changes.2.baseUpdatedAt': ['required'] },
        },
      ]);
      expect(JSON.stringify(results)).not.toContain(MARKER);
      // An invalid record opens no transaction.
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['fromShareId on the dive', { fromShareId: DIVE_ID }, {}],
      ['linkedDiverId on a buddy', {}, { linkedDiverId: DIVE_ID }],
    ])('%s (D85): invalid _unknown, prefixed by the record', async (_case, extra, buddyExtra) => {
      const { service, diveWrites } = setup();
      const { event, participation, observations, site } = diveWriteRequest();
      const record = {
        event,
        participation,
        observations,
        site,
        buddies: [
          {
            id: '01900000-0000-7000-8000-0000000000c1',
            firstName: 'Lucas',
            lastName: 'Bernard',
            levelCode: null,
            isNew: true,
            ...buddyExtra,
          },
        ],
        baseUpdatedAt: null,
        ...extra,
      };

      const { results } = await service.push(
        DIVER_ID,
        batch([deletion(), { kind: 'dive', record }]),
      );

      expect(results[1]).toStrictEqual({
        status: 'invalid',
        id: event.id,
        fieldErrors: { 'changes.1.record._unknown': ['unknown'] },
      });
      expect(diveWrites.writeIn).not.toHaveBeenCalled();
    });

    it('a dive whose base is no SyncInstant: invalid, the id kept only when it is a UUID', async () => {
      const { service } = setup();
      const { event, participation, observations, site, buddies } = diveWriteRequest();
      const record = { event, participation, observations, site, buddies };

      const { results } = await service.push(
        DIVER_ID,
        batch([
          { kind: 'dive', record: { ...record, baseUpdatedAt: '2026-12-18T09:00:00.000Z' } },
          {
            kind: 'dive',
            record: { ...record, event: { ...event, id: MARKER }, baseUpdatedAt: null },
          },
        ]),
      );

      expect(results).toStrictEqual([
        {
          status: 'invalid',
          id: event.id,
          fieldErrors: { 'changes.0.record.baseUpdatedAt': ['sync-instant'] },
        },
        { status: 'invalid', id: null, fieldErrors: { 'changes.1.record.event.id': ['uuid'] } },
      ]);
    });

    it('a site record with deleted (the push never deletes a site): invalid _unknown', async () => {
      const { service } = setup();

      const { results } = await service.push(
        DIVER_ID,
        batch([
          {
            kind: 'site',
            record: {
              id: '01900000-0000-7000-8000-0000000000a1',
              name: 'Revellata',
              locality: null,
              region: null,
              area: null,
              latitude: null,
              longitude: null,
              type: null,
              depthMinM: null,
              depthMaxM: null,
              accessNotes: null,
              createdVia: 'full',
              baseUpdatedAt: null,
              deleted: true,
            },
          },
        ]),
      );

      expect(results).toStrictEqual([
        {
          status: 'invalid',
          id: '01900000-0000-7000-8000-0000000000a1',
          fieldErrors: { 'changes.0.record._unknown': ['unknown'] },
        },
      ]);
    });
  });
});
