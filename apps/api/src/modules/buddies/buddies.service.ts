import { Inject, Injectable } from '@nestjs/common';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { upsertOwnedRow } from '../../common/database/owned-upsert';
import { isUniqueViolation } from '../../common/database/postgres-errors';
import { queryRows } from '../../common/database/query-rows';
import { pullPage } from '../../common/database/sync-pull';
import {
  BuddyLinkConflictError,
  IdentifierConflictError,
  InvalidReferenceError,
} from '../../common/errors/domain-errors';
import { assertWithinPurgeHorizon, isStaleRestore } from '../../common/sync/sync-rules';
import { SYNC_SETTINGS, type SyncSettings } from '../../common/sync/sync-settings';
import type {
  PullPage,
  SyncCursor,
  SyncedWrite,
  SyncWriteResult,
} from '../../common/sync/sync.types';
import { CertificationLevel } from '../certification-levels/certification-level.entity';
import { DiveBuddy } from '../dives/dive-buddy.entity';
import { Buddy, BUDDY_LINK_UNIQUE_INDEX } from './buddy.entity';

/**
 * Every field is required, `null` included (D-22). No `linkedDiverId`: the link to an account is
 * written by the server only, through an accepted connection (RG-45, `linkIn`); a write keeps it.
 */
export interface BuddyWrite extends SyncedWrite {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  /** Current level declared by the owner (D-21); any existing level, even deactivated. */
  readonly certificationLevelId: string | null;
}

/** Names of a contact created from a connection (`createLinkedIn`). */
export interface LinkedContactNames {
  readonly firstName: string;
  readonly lastName: string;
}

/**
 * Buddies are private contacts. Linking one to an E-Deep account shares nothing (H-05, RG-10); the
 * link requires an accepted connection, checked by the caller (`ConnectionsService`, RG-45).
 * `ownerId` always comes from the caller, never from a payload.
 */
@Injectable()
export class BuddiesService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(SYNC_SETTINGS) private readonly settings: SyncSettings,
  ) {}

  /**
   * Synchronised write (create, update, tombstone or restore). A tombstone also removes the buddy
   * from every dive team.
   *
   * @throws {FullSyncRequiredError} | {IdentifierConflictError} | {InvalidReferenceError} (unknown
   *   level) | {BuddyLinkConflictError} (restoring a contact whose account is already linked)
   */
  upsert(ownerId: string, write: BuddyWrite, lastPulledAt: Date): Promise<SyncWriteResult<Buddy>> {
    return this.dataSource.transaction((manager) =>
      this.upsertIn(manager, ownerId, write, lastPulledAt),
    );
  }

  /**
   * `upsert` within the caller's transaction (e.g. a dive written with its new buddies, D-24). The
   * link to an account keeps its server value (`NULL` for a new contact): a device can neither set
   * nor restore a link (RG-45).
   */
  async upsertIn(
    manager: EntityManager,
    ownerId: string,
    write: BuddyWrite,
    lastPulledAt: Date,
  ): Promise<SyncWriteResult<Buddy>> {
    assertWithinPurgeHorizon(lastPulledAt, new Date(), this.settings.purgeHorizonDays);

    const existing = await manager.findOne(Buddy, {
      where: { id: write.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (existing !== null && existing.ownerId !== ownerId) {
      throw new IdentifierConflictError();
    }
    if (existing !== null && isStaleRestore(existing, write)) {
      return { status: 'rejected', current: existing };
    }
    await assertExistingLevel(manager, write.certificationLevelId);

    try {
      await upsertOwnedRow(manager, Buddy, 'ownerId', {
        id: write.id,
        ownerId,
        firstName: write.firstName,
        lastName: write.lastName,
        linkedDiverId: existing?.linkedDiverId ?? null,
        certificationLevelId: write.certificationLevelId,
        deletedAt: write.deletedAt,
      });
    } catch (error) {
      throw isUniqueViolation(error, BUDDY_LINK_UNIQUE_INDEX)
        ? new BuddyLinkConflictError()
        : error;
    }
    if (write.deletedAt !== null) {
      await removeFromDiveTeams(manager, ownerId, write.id);
    }
    return { status: 'applied', current: await manager.findOneByOrFail(Buddy, { id: write.id }) };
  }

  /**
   * Links a live contact of the owner to `diverId`, or unlinks it (`null`). The caller has checked
   * the accepted connection (RG-45). Advances `updated_at` (trigger), so the change is pulled.
   *
   * @returns the contact, or `null` when it is not a live contact of the owner.
   * @throws {BuddyLinkConflictError} when another live contact of the owner is linked to `diverId`.
   */
  async linkIn(
    manager: EntityManager,
    ownerId: string,
    buddyId: string,
    diverId: string | null,
  ): Promise<Buddy | null> {
    const buddy = await manager.findOne(Buddy, {
      where: { id: buddyId, ownerId, deletedAt: IsNull() },
      lock: { mode: 'pessimistic_write' },
    });
    if (buddy === null) {
      return null;
    }
    try {
      await manager.update(Buddy, { id: buddy.id }, { linkedDiverId: diverId });
    } catch (error) {
      throw isUniqueViolation(error, BUDDY_LINK_UNIQUE_INDEX)
        ? new BuddyLinkConflictError()
        : error;
    }
    return manager.findOneByOrFail(Buddy, { id: buddy.id });
  }

  /** The live contact of the owner linked to `diverId`, if any. */
  findLinkedIn(manager: EntityManager, ownerId: string, diverId: string): Promise<Buddy | null> {
    return manager.findOneBy(Buddy, { ownerId, linkedDiverId: diverId, deletedAt: IsNull() });
  }

  /**
   * A new contact of the owner linked to `diverId` (id drawn by the server, UUIDv7), or the live
   * contact already linked to it. The caller has checked the accepted connection (RG-45).
   *
   * @returns the contact and whether it was created.
   */
  async createLinkedIn(
    manager: EntityManager,
    ownerId: string,
    diverId: string,
    names: LinkedContactNames,
  ): Promise<{ readonly buddy: Buddy; readonly created: boolean }> {
    const existing = await this.findLinkedIn(manager, ownerId, diverId);
    if (existing !== null) {
      return { buddy: existing, created: false };
    }
    const [row] = await queryRows<{ id: string }>(manager, 'SELECT uuidv7()::text AS id');
    if (row === undefined) {
      throw new Error('uuidv7() returned no row');
    }
    const { id } = row;
    await manager.insert(Buddy, {
      id,
      ownerId,
      firstName: names.firstName,
      lastName: names.lastName,
      linkedDiverId: diverId,
      certificationLevelId: null,
      deletedAt: null,
    });
    return { buddy: await manager.findOneByOrFail(Buddy, { id }), created: true };
  }

  /**
   * Unlinks every contact of `first` linked to `second` and every contact of `second` linked to
   * `first` (RG-47), tombstones included, so that a later restoration (RG-21) cannot bring a link
   * back. Each one advances its `updated_at` (trigger), so the change is pulled.
   */
  async unlinkBetweenIn(manager: EntityManager, first: string, second: string): Promise<void> {
    await manager
      .createQueryBuilder()
      .update(Buddy)
      .set({ linkedDiverId: null })
      .where(
        '(owner_id = :first AND linked_diver_id = :second) OR (owner_id = :second AND linked_diver_id = :first)',
        { first, second },
      )
      .execute();
  }

  /** Tombstones a buddy and removes it from every dive team. Idempotent. */
  async remove(ownerId: string, buddyId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.update(
        Buddy,
        { id: buddyId, ownerId, deletedAt: IsNull() },
        { deletedAt: new Date() },
      );
      await removeFromDiveTeams(manager, ownerId, buddyId);
    });
  }

  /** Sync pull of the owner's buddies, tombstones included. */
  pull(ownerId: string, cursor: SyncCursor | null, limit?: number): Promise<PullPage<Buddy>> {
    const query = this.dataSource.manager
      .createQueryBuilder(Buddy, 'buddy')
      .where('buddy.ownerId = :ownerId', { ownerId });
    return pullPage(query, cursor, limit);
  }
}

/**
 * The buddy's level must exist (a deactivated one is admitted: nothing is imposed on a third
 * party's level, D-21), as for a participation snapshot (D-09).
 */
async function assertExistingLevel(
  manager: EntityManager,
  certificationLevelId: string | null,
): Promise<void> {
  if (
    certificationLevelId !== null &&
    !(await manager.existsBy(CertificationLevel, { id: certificationLevelId }))
  ) {
    throw new InvalidReferenceError();
  }
}

/** Each removed line touches its participation (trigger), so it comes back in the sync pull. */
async function removeFromDiveTeams(
  manager: EntityManager,
  ownerId: string,
  buddyId: string,
): Promise<void> {
  await manager.delete(DiveBuddy, { ownerId, buddyId });
}
