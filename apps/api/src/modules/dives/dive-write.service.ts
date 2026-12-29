import type {
  ApiFieldErrors,
  DiveWriteBuddy,
  DiveWriteRequest,
  DiveWriteResponse,
  DiveWriteSite,
  SyncDiveWrite,
} from '@e-deep/shared';
import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { DiverId } from '../../common/auth/diver-id';
import { lockIdForTransaction } from '../../common/database/advisory-lock';
import { queryRows } from '../../common/database/query-rows';
import { drawUuidV7In } from '../../common/database/uuidv7';
import { IdentifierConflictError, InvalidReferenceError } from '../../common/errors/domain-errors';
import { isSameUuid, isUuidV7, normalizeUuid } from '../../common/ids/uuid';
import {
  compareSyncInstants,
  toSyncInstant,
  type SyncInstant,
} from '../../common/sync/sync-instant';
import { Buddy } from '../buddies/buddy.entity';
import { BuddiesService } from '../buddies/buddies.service';
import { CertificationLevel } from '../certification-levels/certification-level.entity';
import { DiveSite } from '../dive-sites/dive-site.entity';
import {
  acceptShareIn,
  assertAcceptable,
  assertAcceptedInto,
  lockShareIn,
} from '../dive-shares/share-acceptance';
import { reconcileSharesIn } from '../dive-shares/share-reconciliation';
import { DiveSitesService, resolveMergedSiteIn } from '../dive-sites/dive-sites.service';
import { diveNotFound, DiveLogService } from './dive-log.service';
import { isSameDiveWrite, toDiveWrite, type ParticipationIdentity } from './dive-write.mapper';
import type { Dive, DiveLookup, DiveWrite, SyncedDive } from './dive.types';
import { DivesService } from './dives.service';

/**
 * Agency of the level codes the write contract carries (`levelCode: 'N3'`, without agency): the
 * front only knows the FFESSM levels for now (D-09, `UserLevel`). To widen with the contract.
 */
const LEVEL_CODE_AGENCY = 'FFESSM';

/** `created`: 201; `replayed`: the same creation received again, nothing written, 200. */
export interface DiveCreation {
  readonly outcome: 'created' | 'replayed';
  readonly saved: DiveWriteResponse;
}

/**
 * The channel of a write (D-39), one write path for all three:
 *
 * - `create`: `POST /api/dives`, a creation (or the same creation received again), possibly
 *   accepting a proposal (`fromShareId`, D80);
 * - `replace`: `PUT /api/dives/:id`, a live dive of the diver rewritten, last write wins (D-25);
 * - `sync`: a `dive` change of the sync push, creation or update, under the conflict rule of D-41.
 */
export type DiveWriteMode = 'create' | 'replace' | 'sync';

/** Outcome of an online write; a refusal is thrown (404, 409, 422). */
export type OnlineDiveOutcome = 'created' | 'replaced' | 'replayed';

/** Why the sync refuses a dive (D-41, D-12 a); the client keeps its version as a conflict draft. */
export type SyncDiveRejectReason = 'conflict' | 'stale-restore';

/**
 * Outcome of a `sync` write. `rejected` and `invalid` have written nothing (no site, buddy, dive
 * nor proposal). A business refusal (another diver's id, an unknown reference…) is thrown, as
 * online.
 */
export type SyncDiveOutcome =
  | {
      readonly status: 'applied';
      /** `max(event.updated_at, participation.updated_at)`, read in SQL after the write. */
      readonly updatedAt: SyncInstant;
    }
  | {
      readonly status: 'rejected';
      readonly reason: SyncDiveRejectReason;
      /** The diver's dive as the pull serves it; `null` should it be unreadable (never). */
      readonly current: SyncedDive | null;
    }
  | {
      /** A created id that is not a UUIDv7 (D-45 amended), keyed by its path in the record. */
      readonly status: 'invalid';
      readonly fieldErrors: ApiFieldErrors;
    };

/** The new level of a deleted contact: written once the dive has restored it. */
interface DeferredLevel {
  readonly buddyId: string;
  readonly certificationLevelId: string;
}

/** A member of the dive team as both channels send it (no link from the sync, D85). */
type TeamMember = Omit<DiveWriteBuddy, 'linkedDiverId'>;

/**
 * Writes of a dive (D-24, D-39), online (`POST` / `PUT /api/dives`) and by the sync push, through
 * one path (`writeIn`): in the caller's transaction, the site and the buddies created by name, the
 * level of the existing buddies (D-21), then the aggregate of `upsertDiveIn` (which reconciles the
 * dive proposals, D85). Any failure writes nothing. The diver always comes from the caller (the
 * guard), never from the body.
 *
 * Online: LWW without optimistic control (D-25), the last write received wins. Sync: a write based
 * on an outdated state is rejected (D-41). The purge horizon is the push's, checked once per batch.
 */
@Injectable()
export class DiveWriteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly dives: DivesService,
    private readonly sites: DiveSitesService,
    private readonly buddies: BuddiesService,
    private readonly diveLog: DiveLogService,
  ) {}

  /**
   * Creates a dive. Receiving the same creation again (same id, live, same content) writes nothing
   * and answers `replayed`.
   *
   * @throws {IdentifierConflictError} when the id is already taken: different content, a deleted
   *   dive or another diver's event, indistinguishable on purpose.
   * @throws {InvalidReferenceError} for a site or buddy unknown or another diver's, including one
   *   to create under another diver's id (D-24: indistinguishable), or a new contact linked to a
   *   diver who is not an accepted connection (RG-45).
   * @throws {ShareUnavailableError} for a `fromShareId` that this dive cannot accept (D80): the
   *   whole creation is refused, the proposal stays as it was.
   * @throws {DomainError} from the services.
   */
  create(diverId: DiverId, request: DiveWriteRequest): Promise<DiveCreation> {
    return this.dataSource.transaction(async (manager): Promise<DiveCreation> => {
      const outcome = await this.writeIn(manager, diverId, request, 'create');
      return {
        outcome: outcome === 'replayed' ? 'replayed' : 'created',
        saved: await this.diveLog.numberOfIn(manager, diverId, request.event.id),
      };
    });
  }

  /**
   * Replaces a live dive of the diver as a whole. Keeps its participation and the level snapshot
   * of the participation (D-09). Neither creates nor restores a dive.
   *
   * @param id the route id, the same UUID as `request.event.id` (checked by the controller).
   * @throws {NotFoundException} when the dive is absent, deleted or another diver's (same 404).
   * @throws {InvalidReferenceError} | {DomainError} from the services.
   */
  replace(diverId: DiverId, id: string, request: DiveWriteRequest): Promise<DiveWriteResponse> {
    return this.dataSource.transaction(async (manager) => {
      if (!isSameUuid(id, request.event.id)) {
        // Unreachable: the controller already answers 400 `matches-route`. Kept as a safety net.
        throw diveNotFound();
      }
      await this.writeIn(manager, diverId, request, 'replace');
      return this.diveLog.numberOfIn(manager, diverId, id);
    });
  }

  /**
   * `DELETE /api/dives/:id` (D-43): tombstones a dive of the diver and withdraws its pending
   * proposals, in one transaction (`DivesService.deleteDive`). Idempotent: a dive already deleted
   * answers the same, without writing.
   *
   * @throws {NotFoundException} when the dive is absent or another diver's (same 404).
   */
  async delete(diverId: DiverId, id: string): Promise<void> {
    if (!(await this.dives.deleteDive(diverId, id))) {
      throw diveNotFound();
    }
  }

  /**
   * The one write path of a dive (D-39), within the caller's transaction. In order: the id locked
   * (`create` and `sync`: a creation received twice waits for the first, then sees it), the site
   * resolved first (RG-36, the lock order of a merge), the dive looked up under lock, the decision
   * of the mode, then the contacts and the aggregate.
   *
   * `sync`: an event of another diver → `IdentifierConflictError`. Otherwise, against
   * `max(event.updated_at, participation.updated_at)` read in SQL at the microsecond (D-41):
   * - a base not older than that instant: written (updated, or restored when deleted, D-12 a);
   * - otherwise (base older, or no base), a deleted dive (the write is always live) →
   *   `rejected: stale-restore` (D-12 a);
   * - otherwise, a live dive with the same content (`isReplayIn`) is a replay of a write
   *   already applied (creation, update or restoration received again): `applied` with the server
   *   `updated_at`, nothing written (no contact, no aggregate, no proposal);
   * - otherwise → `rejected: conflict`;
   * - an id the server does not know is a creation: the ids the client creates (the event, a new
   *   site, new buddies) must be UUIDv7 (`invalid`, D-45 amended), checked before any write.
   *
   * @throws {DomainError} for a business refusal (identifier conflict, invalid reference…), and
   *   online `NotFoundException` (`replace`).
   */
  writeIn(
    manager: EntityManager,
    diverId: DiverId,
    request: DiveWriteRequest,
    mode: 'create' | 'replace',
  ): Promise<OnlineDiveOutcome>;
  writeIn(
    manager: EntityManager,
    diverId: DiverId,
    request: SyncDiveWrite,
    mode: 'sync',
  ): Promise<SyncDiveOutcome>;
  async writeIn(
    manager: EntityManager,
    diverId: DiverId,
    request: DiveWriteRequest | SyncDiveWrite,
    mode: DiveWriteMode,
  ): Promise<OnlineDiveOutcome | SyncDiveOutcome> {
    if (mode !== 'replace') {
      await lockIdForTransaction(manager, request.event.id);
    }
    const siteId = await resolveSiteFirst(manager, diverId, request);
    const lookup = await this.dives.findDiveForWriteIn(manager, diverId, request.event.id);
    switch (mode) {
      case 'create':
        return this.createIn(manager, diverId, request, siteId, lookup);
      case 'replace':
        return this.replaceIn(manager, diverId, request, siteId, lookup);
      case 'sync':
        return this.syncIn(manager, diverId, request, siteId, lookup);
    }
  }

  private async createIn(
    manager: EntityManager,
    diverId: DiverId,
    request: DiveWriteRequest,
    siteId: string,
    lookup: DiveLookup,
  ): Promise<OnlineDiveOutcome> {
    if (lookup.status === 'foreign') {
      throw new IdentifierConflictError();
    }
    // Locked after the dive's id: two acceptances of one proposal run one after the other.
    const fromShareId = request.fromShareId ?? null;
    const share = fromShareId === null ? null : await lockShareIn(manager, fromShareId);
    if (lookup.status === 'own') {
      const { dive } = lookup;
      const write = withSite(toDiveWrite(request, dive.participation), siteId);
      if (!isLive(dive) || !(await isReplayIn(manager, diverId, request, write, dive))) {
        throw new IdentifierConflictError();
      }
      if (fromShareId !== null) {
        assertAcceptedInto(share, diverId, request.event.id);
      }
      return 'replayed';
    }
    const accepted = fromShareId === null ? null : assertAcceptable(share, diverId);
    await this.writeAggregateIn(manager, diverId, request, siteId, null, null, 'create');
    if (accepted !== null) {
      await acceptShareIn(manager, accepted.id, request.event.id);
      // Now that this dive comes from the proposal, it proposes nothing back to its source (RG-51).
      await reconcileSharesIn(manager, diverId, request.event.id);
    }
    return 'created';
  }

  private async replaceIn(
    manager: EntityManager,
    diverId: DiverId,
    request: DiveWriteRequest,
    siteId: string,
    lookup: DiveLookup,
  ): Promise<OnlineDiveOutcome> {
    if (lookup.status !== 'own' || !isLive(lookup.dive)) {
      throw diveNotFound();
    }
    await this.writeAggregateIn(manager, diverId, request, siteId, lookup.dive, null, 'replace');
    return 'replaced';
  }

  private async syncIn(
    manager: EntityManager,
    diverId: DiverId,
    request: SyncDiveWrite,
    siteId: string,
    lookup: DiveLookup,
  ): Promise<SyncDiveOutcome> {
    if (lookup.status === 'foreign') {
      throw new IdentifierConflictError();
    }
    const eventId = request.event.id;
    const base = request.baseUpdatedAt === null ? null : toSyncInstant(request.baseUpdatedAt);
    const existing = lookup.status === 'own' ? lookup.dive : null;
    if (existing !== null) {
      const serverUpdatedAt = await this.readDiveUpdatedAtOrFail(manager, diverId, eventId);
      const write = withSite(toDiveWrite(request, existing.participation), siteId);
      const decision = await syncDecisionOf(serverUpdatedAt, base, existing, () =>
        isReplayIn(manager, diverId, request, write, existing),
      );
      if (decision === 'replay') {
        return { status: 'applied', updatedAt: serverUpdatedAt };
      }
      if (decision !== 'write') {
        return {
          status: 'rejected',
          reason: decision,
          current: await this.dives.readSyncedDiveIn(manager, diverId, eventId),
        };
      }
    }
    const fieldErrors = await createdIdErrors(manager, request, existing === null);
    if (Object.keys(fieldErrors).length > 0) {
      return { status: 'invalid', fieldErrors };
    }
    await this.writeAggregateIn(manager, diverId, request, siteId, existing, base, 'sync');
    return {
      status: 'applied',
      updatedAt: await this.readDiveUpdatedAtOrFail(manager, diverId, eventId),
    };
  }

  /**
   * The contacts, then the aggregate, then the level of the contacts the dive has restored.
   *
   * @param existing the dive rewritten (its participation and level snapshot are kept, D-09), or
   *   `null` for a creation (participation drawn by the server in v7, D-45).
   * @param base the client's `baseUpdatedAt` (sync), so that a restoration it is entitled to is
   *   not taken for a stale one; `null` online.
   */
  private async writeAggregateIn(
    manager: EntityManager,
    diverId: DiverId,
    request: DiveWriteRequest | SyncDiveWrite,
    siteId: string,
    existing: Dive | null,
    base: SyncInstant | null,
    mode: DiveWriteMode,
  ): Promise<void> {
    const deferredLevels = await this.writeContacts(manager, diverId, request, mode);
    // Drawn by the server in v7 (D-45), like every id the server decides.
    const participation: ParticipationIdentity = existing?.participation ?? {
      id: await drawUuidV7In(manager),
      certificationLevelId: null,
    };
    await this.writeDive(
      manager,
      diverId,
      withBase(withSite(toDiveWrite(request, participation), siteId), base),
    );
    for (const deferred of deferredLevels) {
      await this.writeRestoredBuddyLevel(manager, diverId, deferred);
    }
  }

  private async readDiveUpdatedAtOrFail(
    manager: EntityManager,
    diverId: DiverId,
    eventId: string,
  ): Promise<SyncInstant> {
    const updatedAt = await this.dives.readDiveUpdatedAtIn(manager, diverId, eventId);
    if (updatedAt === null) {
      // The dive is the diver's, found or written by this transaction: a programming error.
      throw new Error('Dive not found after its lookup');
    }
    return updatedAt;
  }

  /** @returns the levels to write once the dive has restored their (deleted) contacts. */
  private async writeContacts(
    manager: EntityManager,
    diverId: DiverId,
    request: DiveWriteRequest | SyncDiveWrite,
    mode: DiveWriteMode,
  ): Promise<DeferredLevel[]> {
    if (request.site.isNew) {
      await this.createSite(manager, diverId, request.site);
    }
    const deferred: DeferredLevel[] = [];
    // Sequential (the transaction has a single connection) and sorted by id: two writes sharing
    // buddies lock them in the same order, so they cannot deadlock.
    for (const buddy of sortedById<TeamMember & Pick<DiveWriteBuddy, 'linkedDiverId'>>(
      request.buddies,
    )) {
      let level: DeferredLevel | null;
      if (buddy.isNew) {
        // No link from the sync (D85): its DTO refuses `linkedDiverId`, ignored here all the same.
        const linkedDiverId = mode === 'sync' ? null : (buddy.linkedDiverId ?? null);
        level = await this.createBuddy(manager, diverId, buddy, linkedDiverId);
      } else {
        level = await this.updateBuddyLevel(manager, diverId, buddy);
      }
      if (level !== null) {
        deferred.push(level);
      }
    }
    return deferred;
  }

  /**
   * A site created from the dive form (`quick`, RG-34): known by its name only (D-23), or with the
   * details of a proposal's site (D80, checked by the rules of the sites API). Already the diver's
   * (a retried creation, a site enriched since, or merged since: the dive is then redirected to
   * its target, RG-36): left as is.
   *
   * @throws {InvalidReferenceError} when the id is another diver's site.
   */
  private async createSite(
    manager: EntityManager,
    diverId: DiverId,
    site: DiveWriteSite,
  ): Promise<void> {
    const existing = await manager.findOneBy(DiveSite, { id: site.id });
    if (existing !== null) {
      assertOwnedBy(existing.ownerId, diverId);
      return;
    }
    const details = site.details ?? null;
    await this.sites.upsertIn(manager, diverId, {
      id: site.id,
      name: site.name,
      locality: details?.locality ?? null,
      region: details?.region ?? null,
      area: details?.area ?? null,
      latitude: details?.latitude ?? null,
      longitude: details?.longitude ?? null,
      type: details?.type ?? null,
      depthMinM: null,
      depthMaxM: null,
      accessNotes: null,
      createdVia: 'quick',
      baseUpdatedAt: null,
      deleted: false,
    });
  }

  /**
   * A buddy known by its name (and level), linked to a connection when `linkedDiverId` says so
   * (checked by `assertLinkableDiverIn`, RG-45). Already the diver's: left as is, like a site,
   * except its level: another dive written offline may have created it with another one.
   *
   * @returns like `updateBuddyLevel`.
   * @throws {InvalidReferenceError} when the id is another diver's buddy, the level unknown, or the
   *   diver to link not an accepted connection.
   * @throws {BuddyLinkConflictError} when another live contact is linked to that diver.
   */
  private async createBuddy(
    manager: EntityManager,
    diverId: DiverId,
    buddy: TeamMember,
    linkedDiverId: string | null,
  ): Promise<DeferredLevel | null> {
    const existing = await manager.findOneBy(Buddy, { id: buddy.id });
    if (existing !== null) {
      assertOwnedBy(existing.ownerId, diverId);
      return this.updateBuddyLevel(manager, diverId, buddy);
    }
    await this.buddies.upsertIn(manager, diverId, {
      id: buddy.id,
      firstName: buddy.firstName,
      lastName: buddy.lastName,
      linkedDiverId,
      certificationLevelId:
        buddy.levelCode === null ? null : await levelIdOf(manager, buddy.levelCode),
      baseUpdatedAt: null,
      deleted: false,
    });
    return null;
  }

  /**
   * The level chosen in the form is the contact's current level (D-21). `null` keeps it. The
   * contact is only locked when its level changes (most saves keep it, and need no lock); the
   * sheet is then read again under lock and rewritten whole with the new level only.
   *
   * A deleted contact is not written here: rewriting a tombstone would advance its `updated_at`
   * for nothing (ARCHITECTURE §11). The live dive restores it (`restoreParents`, D-12 b, with its
   * link check), then its level is written once, onto the live row (`writeRestoredBuddyLevel`).
   *
   * @returns the level to write after the dive for a deleted contact; `null` otherwise.
   * @throws {InvalidReferenceError} for an unknown level, or a buddy that is not the diver's.
   */
  private async updateBuddyLevel(
    manager: EntityManager,
    diverId: DiverId,
    buddy: TeamMember,
  ): Promise<DeferredLevel | null> {
    if (buddy.levelCode === null) {
      return null;
    }
    const where = { id: buddy.id, ownerId: diverId };
    const seen = await manager.findOneBy(Buddy, where);
    if (seen === null) {
      throw new InvalidReferenceError();
    }
    const certificationLevelId = await levelIdOf(manager, buddy.levelCode);
    if (seen.certificationLevelId === certificationLevelId) {
      return null;
    }
    const current = await manager.findOne(Buddy, { where, lock: { mode: 'pessimistic_write' } });
    if (current === null) {
      throw new InvalidReferenceError();
    }
    if (current.certificationLevelId === certificationLevelId) {
      return null;
    }
    if (current.deletedAt !== null) {
      return { buddyId: current.id, certificationLevelId };
    }
    await this.writeBuddyLevel(manager, diverId, current, certificationLevelId);
    return null;
  }

  /** The new level of a contact the dive has just restored, written onto its live row. */
  private async writeRestoredBuddyLevel(
    manager: EntityManager,
    diverId: DiverId,
    { buddyId, certificationLevelId }: DeferredLevel,
  ): Promise<void> {
    const restored = await manager.findOne(Buddy, {
      where: { id: buddyId, ownerId: diverId },
      lock: { mode: 'pessimistic_write' },
    });
    if (restored === null || restored.deletedAt !== null) {
      // A live dive restores every buddy of its team (`restoreParents`): a programming error.
      throw new Error('Buddy of a live dive not restored');
    }
    if (restored.certificationLevelId !== certificationLevelId) {
      await this.writeBuddyLevel(manager, diverId, restored, certificationLevelId);
    }
  }

  /** A live contact sheet rewritten whole, from its locked row, with the new level only. */
  private async writeBuddyLevel(
    manager: EntityManager,
    diverId: DiverId,
    current: Buddy,
    certificationLevelId: string,
  ): Promise<void> {
    await this.buddies.upsertIn(manager, diverId, {
      id: current.id,
      firstName: current.firstName,
      lastName: current.lastName,
      certificationLevelId,
      // A live write onto a live row: never a stale restore, so no base is read (D-41).
      baseUpdatedAt: null,
      deleted: false,
    });
  }

  /**
   * A stale restore cannot happen here (the dive was found live or absent under lock, or its
   * restoration allowed against its `max(updated_at)`); answered as a missing dive should it ever.
   */
  private async writeDive(
    manager: EntityManager,
    diverId: DiverId,
    write: DiveWrite,
  ): Promise<void> {
    const result = await this.dives.upsertDiveIn(manager, diverId, write);
    if (result.status === 'rejected') {
      throw diveNotFound();
    }
  }
}

/** What the sync does with a write onto an existing dive of the diver (D-41, D-12 a). */
type SyncDecision = 'write' | 'replay' | SyncDiveRejectReason;

/**
 * @param serverUpdatedAt `max(event.updated_at, participation.updated_at)`, at the microsecond.
 * @param isReplay whether the write would leave `dive` and its contacts unchanged (`isReplayIn`),
 *   only read when the decision depends on it.
 */
async function syncDecisionOf(
  serverUpdatedAt: SyncInstant,
  base: SyncInstant | null,
  dive: Dive,
  isReplay: () => Promise<boolean>,
): Promise<SyncDecision> {
  // 1. Unchanged since the base: written (an update, or a restoration the client is entitled to).
  if (base !== null && compareSyncInstants(serverUpdatedAt, base) <= 0) {
    return 'write';
  }
  // 2. Changed since the base (or no base), deleted: a pushed dive is always live, so this is a
  //    restoration the client did not see the deletion for. Never a replay: a tombstone is never
  //    the same content as a live write.
  if (!isLive(dive)) {
    return 'stale-restore';
  }
  // 3. Changed since the base (or no base), live, same content: this write already applied (a
  //    creation, update or restoration received again after a 500 or a lost response).
  // 4. Otherwise another write came in between.
  return (await isReplay()) ? 'replay' : 'conflict';
}

/**
 * Whether `request` was already applied to `dive`: the same dive content (`isSameDiveWrite`) and,
 * for each existing buddy whose level it sets (`levelCode` not `null`, D-21), that level already
 * the contact's. A level is part of what the write changes: without it, a write differing from the
 * server only by a buddy's level would be taken for a replay and the level never written.
 *
 * A buddy sent as new is left out: two dives written offline may name the same new buddy with two
 * levels. Replaying the first one, once the second has set its own, is still a replay.
 *
 * @param write the request as it would be written onto `dive` (its participation kept).
 */
async function isReplayIn(
  manager: EntityManager,
  diverId: DiverId,
  request: DiveWriteRequest | SyncDiveWrite,
  write: DiveWrite,
  dive: Dive,
): Promise<boolean> {
  return (
    isSameDiveWrite(write, dive) && (await hasBuddyLevelsIn(manager, diverId, request.buddies))
  );
}

/** A contact of the diver and the code of its current level (`null` agency and code: none). */
interface BuddyLevelRow {
  readonly id: string;
  readonly agency: string | null;
  readonly code: string | null;
}

/**
 * Whether every existing buddy with a `levelCode` already has that level (agency of the contract,
 * like `levelIdOf`). Read in SQL, filtered by the owner, without a lock: the contacts are locked
 * later, sorted by id (`writeContacts`), and a lock here would change that order. A buddy not found
 * (absent or another diver's) has no such level. An unknown code matches no level: not a replay,
 * and the write refuses it later.
 */
async function hasBuddyLevelsIn(
  manager: EntityManager,
  diverId: DiverId,
  buddies: readonly TeamMember[],
): Promise<boolean> {
  const expected = new Map<string, string>();
  for (const { id, isNew, levelCode } of buddies) {
    if (!isNew && levelCode !== null) {
      expected.set(normalizeUuid(id), levelCode);
    }
  }
  if (expected.size === 0) {
    return true;
  }
  const rows = await queryRows<BuddyLevelRow>(
    manager,
    `SELECT b.id::text AS id, l.agency, l.code
       FROM buddies b
       LEFT JOIN certification_levels l ON l.id = b.certification_level_id
      WHERE b.owner_id = $1 AND b.id = ANY($2::uuid[])`,
    [diverId, [...expected.keys()]],
  );
  const current = new Map(
    rows.map(({ id, agency, code }) => [
      normalizeUuid(id),
      agency === LEVEL_CODE_AGENCY ? code : null,
    ]),
  );
  return [...expected].every(([id, levelCode]) => current.get(id) === levelCode);
}

/**
 * D-45 amended: an id the client creates must be a UUIDv7; an id the server already knows keeps
 * its version (whoever owns it: another diver's is refused later, as an invalid reference). Read
 * before any write, keyed by the path of the id in the record.
 *
 * @param diveIsNew whether the event is unknown to the server (a creation).
 */
async function createdIdErrors(
  manager: EntityManager,
  request: SyncDiveWrite,
  diveIsNew: boolean,
): Promise<ApiFieldErrors> {
  const fieldErrors: ApiFieldErrors = {};
  if (diveIsNew && !isUuidV7(request.event.id)) {
    fieldErrors['event.id'] = ['uuid-v7'];
  }
  const { site } = request;
  if (site.isNew && !isUuidV7(site.id) && !(await manager.existsBy(DiveSite, { id: site.id }))) {
    fieldErrors['site.id'] = ['uuid-v7'];
  }
  for (const [index, buddy] of request.buddies.entries()) {
    if (buddy.isNew && !isUuidV7(buddy.id) && !(await manager.existsBy(Buddy, { id: buddy.id }))) {
      fieldErrors[`buddies.${String(index)}.id`] = ['uuid-v7'];
    }
  }
  return fieldErrors;
}

/**
 * The site the dive will reference: a merged site is replaced by its target (RG-36). Resolved
 * first, under a share lock, so that sites are locked before the event, in the order of a merge
 * (sites, then their events): a dive written during a merge cannot deadlock with it.
 */
function resolveSiteFirst(
  manager: EntityManager,
  diverId: DiverId,
  request: DiveWriteRequest | SyncDiveWrite,
): Promise<string> {
  return resolveMergedSiteIn(manager, diverId, request.event.siteId);
}

function withSite(write: DiveWrite, siteId: string): DiveWrite {
  return { ...write, event: { ...write.event, siteId } };
}

/** The client's base on both rows (sync), checked by `upsertDiveIn` against each of them. */
function withBase(write: DiveWrite, baseUpdatedAt: SyncInstant | null): DiveWrite {
  return {
    ...write,
    event: { ...write.event, baseUpdatedAt },
    participation: { ...write.participation, baseUpdatedAt },
  };
}

function isLive({ event, participation }: Dive): boolean {
  return event.deletedAt === null && participation.deletedAt === null;
}

/**
 * An id of another diver cannot be taken over (D-02). Answered like an unknown reference, so that
 * nothing tells another diver's record from a missing one (D-24, ARCHITECTURE §9).
 */
function assertOwnedBy(ownerId: string, diverId: string): void {
  if (ownerId !== diverId) {
    throw new InvalidReferenceError();
  }
}

/** By normalised id, in code-point order: the order of PostgreSQL on `uuid` (`canonicalUuids`). */
function sortedById<T extends { readonly id: string }>(buddies: readonly T[]): T[] {
  const keyed = buddies.map((buddy) => ({ buddy, key: normalizeUuid(buddy.id) }));
  keyed.sort((left, right) => (left.key < right.key ? -1 : left.key > right.key ? 1 : 0));
  return keyed.map(({ buddy }) => buddy);
}

/** @throws {InvalidReferenceError} for an unknown code. */
async function levelIdOf(manager: EntityManager, code: string): Promise<string> {
  const level = await manager.findOneBy(CertificationLevel, { agency: LEVEL_CODE_AGENCY, code });
  if (level === null) {
    throw new InvalidReferenceError();
  }
  return level.id;
}
