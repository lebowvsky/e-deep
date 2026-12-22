import type {
  ApiFieldErrors,
  SyncPushResponse,
  SyncPushResult,
  SyncRecordFailureCode,
  SyncRejectReason,
} from '@e-deep/shared';
import { Inject, Injectable } from '@nestjs/common';
import { plainToInstance, type ClassConstructor } from 'class-transformer';
import { isUUID, validate } from 'class-validator';
import { DataSource, type EntityManager } from 'typeorm';
import type { DiverId } from '../../common/auth/diver-id';
import { lockIdForTransaction } from '../../common/database/advisory-lock';
import { queryRows } from '../../common/database/query-rows';
import { readUpdatedAtIn, syncInstantSql } from '../../common/database/sync-instant-sql';
import { DomainError, IdentifierConflictError } from '../../common/errors/domain-errors';
import { isUuidV7 } from '../../common/ids/uuid';
import {
  compareSyncInstants,
  toSyncInstant,
  type SyncInstant,
} from '../../common/sync/sync-instant';
import { assertInstantWithinPurgeHorizon } from '../../common/sync/sync-rules';
import { SYNC_SETTINGS, type SyncSettings } from '../../common/sync/sync-settings';
import { toFieldErrors } from '../../common/validation/field-errors';
import { VALIDATOR_OPTIONS } from '../../common/validation/validation-pipe';
import { DiveSite } from '../dive-sites/dive-site.entity';
import { DiveSitesService } from '../dive-sites/dive-sites.service';
import { isSameSiteWrite, toDiveSiteWrite } from '../dive-sites/site-write.mapper';
import { DiveWriteService } from '../dives/dive-write.service';
import { requestConsistencyErrors } from '../dives/dto/validators/request-consistency';
import { DivesService } from '../dives/dives.service';
import { SyncDiveDeleteDto } from './dto/sync-dive-delete.dto';
import { SyncDiveWriteDto } from './dto/sync-dive-write.dto';
import { SyncSiteWriteDto } from './dto/sync-site-write.dto';
import type { SyncPushBatch, UncheckedChange, UncheckedObject } from './sync-push-request';
import { prefixFieldErrors, toSyncDiveRecord, toSyncSiteRecord } from './sync-push.mapper';

/** The business refusals a record can answer, by `DomainError` code; any other error is a 500. */
const FAILURE_CODES: ReadonlySet<string> = new Set(
  Object.keys({
    'not-found': true,
    'identifier-conflict': true,
    'invalid-reference': true,
    'inactive-certification-level': true,
    'buddy-link-conflict': true,
    'duplicate-observation': true,
    'too-many-observations': true,
    'unsupported-contract-value': true,
  } satisfies Record<SyncRecordFailureCode, true>),
);

function isFailureCode(code: string): code is SyncRecordFailureCode {
  return FAILURE_CODES.has(code);
}

/** A record validated by its DTO, or its errors keyed by their path in the record. */
type Validated<T> =
  | { readonly value: T; readonly fieldErrors: null }
  | { readonly value: null; readonly fieldErrors: ApiFieldErrors };

/**
 * The sync push (D-39, D-41, D-44, D85): a batch of up to 25 changes, applied in order, **each in
 * its own transaction**, with one result per change. The purge horizon is checked once for the
 * batch. A record is validated by the DTO of the web (same rules, D-39); an invalid or refused
 * record never stops the next ones. A business refusal is a `failed` result; any other error ends
 * the request (500), the records already applied stay so. The batch is idempotent: replaying it
 * gives the same results without duplicates, a creation, update or restoration already applied
 * being recognised by its content (`applied` with the server's instant, nothing written). A
 * `dive-delete` already applied answers `applied` as well.
 *
 * Every read and write is the diver's (`DiverId`, owner filters in SQL); the `current` of a
 * rejected record is read among the diver's rows only. Nothing here is logged: no id, no content
 * (ARCHITECTURE §9, D54).
 */
@Injectable()
export class SyncPushService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(SYNC_SETTINGS) private readonly settings: SyncSettings,
    private readonly sites: DiveSitesService,
    private readonly dives: DivesService,
    private readonly diveWrites: DiveWriteService,
  ) {}

  /**
   * @throws {FullSyncRequiredError} when `lastPulledAt` is earlier than the purge horizon: a record
   *   purged meanwhile would be recreated (D-12 d). Nothing is applied.
   */
  async push(diverId: DiverId, batch: SyncPushBatch): Promise<SyncPushResponse> {
    const serverTime = await readServerTime(this.dataSource);
    assertInstantWithinPurgeHorizon(batch.lastPulledAt, serverTime, this.settings.purgeHorizonDays);
    const results: SyncPushResult[] = [];
    for (const [index, change] of batch.changes.entries()) {
      results.push(await this.apply(diverId, change, `changes.${String(index)}.`));
    }
    return { results, serverTime };
  }

  /** @param path the path of the change in the body (`changes.3.`). */
  private async apply(
    diverId: DiverId,
    change: UncheckedChange,
    path: string,
  ): Promise<SyncPushResult> {
    switch (change.kind) {
      case 'site': {
        const { value, fieldErrors } = await validateRecord(SyncSiteWriteDto, change.record);
        if (value === null) {
          return invalid(change.record.id, prefixFieldErrors(fieldErrors, `${path}record.`));
        }
        return this.settle(value.id, (manager) =>
          this.pushSiteIn(manager, diverId, value, `${path}record.`),
        );
      }
      case 'dive': {
        const event = change.record.event;
        const eventId = isObject(event) ? event.id : undefined;
        const validated = await validateRecord(SyncDiveWriteDto, change.record);
        const fieldErrors =
          validated.value === null
            ? validated.fieldErrors
            : requestConsistencyErrors(validated.value);
        if (validated.value === null || Object.keys(fieldErrors).length > 0) {
          return invalid(eventId, prefixFieldErrors(fieldErrors, `${path}record.`));
        }
        const record = validated.value;
        return this.settle(record.event.id, (manager) =>
          this.pushDiveIn(manager, diverId, record, `${path}record.`),
        );
      }
      case 'dive-delete': {
        const { value, fieldErrors } = await validateRecord(SyncDiveDeleteDto, change.fields);
        if (value === null) {
          return invalid(change.fields.id, prefixFieldErrors(fieldErrors, path));
        }
        return this.settle(value.id, (manager) => this.deleteDiveIn(manager, diverId, value));
      }
    }
  }

  /**
   * Runs one record in its own transaction. A business refusal (`DomainError` with a code of
   * `SyncRecordFailureCode`) rolls it back and answers `failed`; any other error is rethrown.
   */
  private async settle(
    id: string,
    run: (manager: EntityManager) => Promise<SyncPushResult>,
  ): Promise<SyncPushResult> {
    try {
      return await this.dataSource.transaction(run);
    } catch (error) {
      if (error instanceof DomainError && isFailureCode(error.code)) {
        return { status: 'failed', id, code: error.code };
      }
      throw error;
    }
  }

  /**
   * A `site` change (D-41), decided in this order under the row lock: another diver's id →
   * `identifier-conflict`; a merged site → `rejected: merged` (RG-36, its tombstone names the
   * target); a base not older than the site → written (updated, or restored); otherwise (base
   * older, or none) a deleted site → `stale-restore`, a live site with the same content → a replay
   * of a write already applied (`applied`, nothing written), another content → `conflict`. A
   * creation needs a UUIDv7 (D-45 amended). The origin of an existing site is kept (RG-34).
   */
  private async pushSiteIn(
    manager: EntityManager,
    diverId: DiverId,
    record: SyncSiteWriteDto,
    path: string,
  ): Promise<SyncPushResult> {
    // Two creations of the same new id: the second waits, then sees the first.
    await lockIdForTransaction(manager, record.id);
    const existing = await manager.findOne(DiveSite, {
      where: { id: record.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (existing !== null && existing.ownerId !== diverId) {
      throw new IdentifierConflictError();
    }
    const base = toBase(record.baseUpdatedAt);
    if (existing === null) {
      if (!isUuidV7(record.id)) {
        return invalid(record.id, { [`${path}id`]: ['uuid-v7'] });
      }
    } else {
      const reject = (reason: SyncRejectReason) =>
        this.rejectSiteIn(manager, diverId, record.id, reason);
      if (existing.mergedIntoId !== null) {
        return reject('merged');
      }
      const serverUpdatedAt = await readUpdatedAtIn(manager, DiveSite, existing.id);
      const changedSinceBase = base === null || compareSyncInstants(serverUpdatedAt, base) > 0;
      // Unchanged since the base: written below (an update, or a restoration it is entitled to).
      if (changedSinceBase) {
        if (existing.deletedAt !== null) {
          // Never a replay: a tombstone is never the same content as a live write.
          return reject('stale-restore');
        }
        if (isSameSiteWrite(toDiveSiteWrite(record, existing.createdVia), existing)) {
          // A write already applied, received again (a 500 mid-batch, a lost response): nothing
          // written, the server's instant answered.
          return { status: 'applied', id: record.id, updatedAt: serverUpdatedAt };
        }
        return reject('conflict');
      }
    }
    const result = await this.sites.upsertIn(manager, diverId, {
      ...toDiveSiteWrite(record, record.createdVia),
      baseUpdatedAt: base,
    });
    if (result.status === 'rejected') {
      // Unreachable (decided above under the same lock); answered from the row should it happen.
      return this.rejectSiteIn(
        manager,
        diverId,
        record.id,
        result.current.mergedIntoId === null ? 'stale-restore' : 'merged',
      );
    }
    return {
      status: 'applied',
      id: record.id,
      updatedAt: await readUpdatedAtIn(manager, DiveSite, record.id),
    };
  }

  private async rejectSiteIn(
    manager: EntityManager,
    diverId: DiverId,
    siteId: string,
    reason: SyncRejectReason,
  ): Promise<SyncPushResult> {
    const current = await this.sites.readSyncedSiteIn(manager, diverId, siteId);
    return {
      status: 'rejected',
      id: siteId,
      reason,
      current: current === null ? null : toSyncSiteRecord(current),
    };
  }

  /** A `dive` change: the web's write path in `sync` mode (`DiveWriteService.writeIn`, D-39). */
  private async pushDiveIn(
    manager: EntityManager,
    diverId: DiverId,
    record: SyncDiveWriteDto,
    path: string,
  ): Promise<SyncPushResult> {
    const id = record.event.id;
    const outcome = await this.diveWrites.writeIn(manager, diverId, record, 'sync');
    switch (outcome.status) {
      case 'applied':
        return { status: 'applied', id, updatedAt: outcome.updatedAt };
      case 'rejected':
        return {
          status: 'rejected',
          id,
          reason: outcome.reason,
          current: outcome.current === null ? null : toSyncDiveRecord(outcome.current),
        };
      case 'invalid':
        return invalid(id, prefixFieldErrors(outcome.fieldErrors, path));
    }
  }

  /**
   * A `dive-delete` change (D-43): absent or another diver's → `not-found` (the same answer);
   * already deleted → `applied`, nothing written; changed since the base → `conflict` (D-41);
   * otherwise tombstoned with the online route's `tombstoneDiveIn`, which withdraws its pending
   * proposals (D85).
   */
  private async deleteDiveIn(
    manager: EntityManager,
    diverId: DiverId,
    change: SyncDiveDeleteDto,
  ): Promise<SyncPushResult> {
    const { id } = change;
    const lookup = await this.dives.findDiveForWriteIn(manager, diverId, id);
    if (lookup.status !== 'own') {
      return { status: 'failed', id, code: 'not-found' };
    }
    const { dive } = lookup;
    const serverUpdatedAt = await this.readDiveUpdatedAtIn(manager, diverId, id);
    if (dive.event.deletedAt !== null && dive.participation.deletedAt !== null) {
      return { status: 'applied', id, updatedAt: serverUpdatedAt };
    }
    if (compareSyncInstants(serverUpdatedAt, toSyncInstant(change.baseUpdatedAt)) > 0) {
      const current = await this.dives.readSyncedDiveIn(manager, diverId, id);
      return {
        status: 'rejected',
        id,
        reason: 'conflict',
        current: current === null ? null : toSyncDiveRecord(current),
      };
    }
    await this.dives.tombstoneDiveIn(manager, diverId, dive);
    return {
      status: 'applied',
      id,
      updatedAt: await this.readDiveUpdatedAtIn(manager, diverId, id),
    };
  }

  private async readDiveUpdatedAtIn(
    manager: EntityManager,
    diverId: DiverId,
    eventId: string,
  ): Promise<SyncInstant> {
    const updatedAt = await this.dives.readDiveUpdatedAtIn(manager, diverId, eventId);
    if (updatedAt === null) {
      // Found `own` under lock by this transaction: a programming error.
      throw new Error('Dive not found after its lookup');
    }
    return updatedAt;
  }
}

/**
 * Validates a record by its DTO with the options of the global pipe (`VALIDATOR_OPTIONS`): the
 * same rules and codes as the web body (D-39), unknown properties included (`_unknown`).
 */
async function validateRecord<T extends object>(
  dto: ClassConstructor<T>,
  plain: UncheckedObject,
): Promise<Validated<T>> {
  const value = plainToInstance(dto, plain);
  const errors = await validate(value, { ...VALIDATOR_OPTIONS });
  return errors.length === 0
    ? { value, fieldErrors: null }
    : { value: null, fieldErrors: toFieldErrors(errors) };
}

/** `invalid`, with the record's id when it is a UUID (never an arbitrary value sent back). */
function invalid(id: unknown, fieldErrors: ApiFieldErrors): SyncPushResult {
  return {
    status: 'invalid',
    id: typeof id === 'string' && isUUID(id, 'all') ? id : null,
    fieldErrors,
  };
}

function toBase(baseUpdatedAt: string | null): SyncInstant | null {
  // Checked by the DTO (`IsSyncInstant`); `toSyncInstant` brands it.
  return baseUpdatedAt === null ? null : toSyncInstant(baseUpdatedAt);
}

function isObject(value: unknown): value is UncheckedObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `now()` of the server, at the microsecond: the batch's `serverTime` and horizon reference. */
async function readServerTime(dataSource: DataSource): Promise<SyncInstant> {
  const [row] = await queryRows<{ server_time: string }>(
    dataSource,
    `SELECT ${syncInstantSql('now()')} AS server_time`,
  );
  if (row === undefined) {
    throw new Error('No server time');
  }
  return toSyncInstant(row.server_time);
}
