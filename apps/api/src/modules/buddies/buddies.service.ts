import type { BuddyListItem, BuddyListResponse } from '@e-deep/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { upsertOwnedRow } from '../../common/database/owned-upsert';
import { isUniqueViolation } from '../../common/database/postgres-errors';
import { queryRows } from '../../common/database/query-rows';
import { drawUuidV7In } from '../../common/database/uuidv7';
import { isStaleRestoreIn } from '../../common/database/sync-instant-sql';
import { pullPage } from '../../common/database/sync-pull';
import {
  BuddyLinkConflictError,
  IdentifierConflictError,
  InvalidReferenceError,
} from '../../common/errors/domain-errors';
import type { DiverId } from '../../common/auth/diver-id';
import { assertWithinPurgeHorizon, tombstoneToWrite } from '../../common/sync/sync-rules';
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
 * Every field is required, `null` included (D-22), but `linkedDiverId`: absent keeps the stored
 * link (`NULL` for a new contact); a diver must pass `assertLinkableDiverIn` (RG-45), `null`
 * unlinks.
 */
export interface BuddyWrite extends SyncedWrite {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly linkedDiverId?: string | null;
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
   * `GET /api/buddies` (D83): the live contacts of the owner, with the number of the owner's live
   * dives (participation and event both alive, D-08) whose team holds each of them, as the dashboard
   * counts them. Most dives first, then last name, first name (ICU root collation: case and accents
   * do not decide the order, unlike the byte order of the database's default collation), then id.
   */
  async list(ownerId: string): Promise<BuddyListResponse> {
    const rows = await queryRows<BuddyListRow>(this.dataSource, BUDDY_LIST_SQL, [ownerId]);
    return { buddies: rows.map(toBuddyListItem) };
  }

  /**
   * Synchronised write (create, update, tombstone or restore). A tombstone also removes the buddy
   * from every dive team.
   *
   * @throws {FullSyncRequiredError} | {IdentifierConflictError} | {InvalidReferenceError} (unknown
   *   level) | {BuddyLinkConflictError} (restoring a contact whose account is already linked)
   */
  upsert(ownerId: DiverId, write: BuddyWrite, lastPulledAt: Date): Promise<SyncWriteResult<Buddy>> {
    return this.dataSource.transaction((manager) =>
      this.upsertIn(manager, ownerId, write, lastPulledAt),
    );
  }

  /**
   * `upsert` within the caller's transaction (e.g. a dive written with its new buddies, D-24). A
   * new link is checked by `assertLinkableDiverIn` (RG-45), whatever the channel. A tombstone is
   * timestamped by the server (D-42).
   */
  async upsertIn(
    manager: EntityManager,
    ownerId: DiverId,
    write: BuddyWrite,
    lastPulledAt: Date,
  ): Promise<SyncWriteResult<Buddy>> {
    const now = new Date();
    assertWithinPurgeHorizon(lastPulledAt, now, this.settings.purgeHorizonDays);

    const existing = await manager.findOne(Buddy, {
      where: { id: write.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (existing !== null && existing.ownerId !== ownerId) {
      throw new IdentifierConflictError();
    }
    if (existing !== null && (await isStaleRestoreIn(manager, Buddy, existing, write))) {
      return { status: 'rejected', current: existing };
    }
    await assertExistingLevel(manager, write.certificationLevelId);
    const linkedDiverId =
      write.linkedDiverId === undefined ? (existing?.linkedDiverId ?? null) : write.linkedDiverId;
    if (linkedDiverId !== null && linkedDiverId !== existing?.linkedDiverId) {
      await assertLinkableDiverIn(manager, ownerId, linkedDiverId);
    }

    try {
      await upsertOwnedRow(manager, Buddy, 'ownerId', {
        id: write.id,
        ownerId,
        firstName: write.firstName,
        lastName: write.lastName,
        linkedDiverId,
        certificationLevelId: write.certificationLevelId,
        ...tombstoneToWrite(existing, write.deleted, now),
      });
    } catch (error) {
      throw isUniqueViolation(error, BUDDY_LINK_UNIQUE_INDEX)
        ? new BuddyLinkConflictError()
        : error;
    }
    if (write.deleted) {
      await removeFromDiveTeams(manager, ownerId, write.id);
    }
    return { status: 'applied', current: await manager.findOneByOrFail(Buddy, { id: write.id }) };
  }

  /**
   * Links a live contact of the owner to `diverId`, or unlinks it (`null`). Advances `updated_at`
   * (trigger), so the change is pulled.
   *
   * @returns the contact, or `null` when it is not a live contact of the owner.
   * @throws {InvalidReferenceError} when `diverId` cannot be linked (`assertLinkableDiverIn`).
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
    if (diverId !== null) {
      await assertLinkableDiverIn(manager, ownerId, diverId);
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
   * contact already linked to it.
   *
   * @returns the contact and whether it was created.
   * @throws {InvalidReferenceError} when `diverId` cannot be linked (`assertLinkableDiverIn`).
   */
  async createLinkedIn(
    manager: EntityManager,
    ownerId: string,
    diverId: string,
    names: LinkedContactNames,
  ): Promise<{ readonly buddy: Buddy; readonly created: boolean }> {
    await assertLinkableDiverIn(manager, ownerId, diverId);
    const existing = await this.findLinkedIn(manager, ownerId, diverId);
    if (existing !== null) {
      return { buddy: existing, created: false };
    }
    const id = await drawUuidV7In(manager);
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

  /** Sync pull of the owner's buddies, tombstones included, within the caller's transaction. */
  pullIn(
    manager: EntityManager,
    ownerId: DiverId,
    cursor: SyncCursor | null,
    limit?: number,
  ): Promise<PullPage<Buddy>> {
    const query = manager
      .createQueryBuilder(Buddy, 'buddy')
      .where('buddy.ownerId = :ownerId', { ownerId });
    return pullPage(query, cursor, limit);
  }
}

interface BuddyListRow {
  id: string;
  first_name: string;
  last_name: string;
  linked_diver_id: string | null;
  dive_count: number;
}

/**
 * Live contacts of the owner ($1) with their count of shared live dives. The team lines are those of
 * the owner's own participations (`dive_buddies.owner_id`), joined to a live participation and a
 * live event, as `LIVE_DIVES` of the dashboard.
 */
const BUDDY_LIST_SQL = `
  WITH shared AS (
    SELECT db.buddy_id, count(*)::int AS dive_count
      FROM dive_buddies db
      JOIN dive_participations p ON p.id = db.participation_id
      JOIN dive_events e ON e.id = p.dive_event_id
     WHERE db.owner_id = $1 AND p.diver_id = $1 AND p.deleted_at IS NULL AND e.deleted_at IS NULL
     GROUP BY db.buddy_id
  )
  SELECT b.id, b.first_name, b.last_name, b.linked_diver_id,
         coalesce(s.dive_count, 0)::int AS dive_count
    FROM buddies b
    LEFT JOIN shared s ON s.buddy_id = b.id
   WHERE b.owner_id = $1 AND b.deleted_at IS NULL
   ORDER BY dive_count DESC, b.last_name COLLATE "und-x-icu", b.first_name COLLATE "und-x-icu", b.id`;

function toBuddyListItem(row: BuddyListRow): BuddyListItem {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    linkedDiverId: row.linked_diver_id,
    diveCount: row.dive_count,
  };
}

/**
 * RG-45, the one rule of a link, whatever writes it (link route, contact created from a connection,
 * dive write, synchronisation): a contact is only linked to another diver with whom its owner has
 * an **accepted** connection, and no block either way. Answered like an unknown reference (D-24).
 *
 * @throws {InvalidReferenceError}
 */
export async function assertLinkableDiverIn(
  manager: EntityManager,
  ownerId: string,
  diverId: string,
): Promise<void> {
  const [row] = await queryRows<{ linkable: boolean }>(
    manager,
    `SELECT $1::uuid <> $2::uuid
         AND EXISTS (
           SELECT 1 FROM diver_connections c
            WHERE c.status = 'accepted'
              AND c.diver_a_id = LEAST($1::uuid, $2::uuid)
              AND c.diver_b_id = GREATEST($1::uuid, $2::uuid)
         )
         AND NOT EXISTS (
           SELECT 1 FROM diver_blocks k
            WHERE (k.blocker_id = $1 AND k.blocked_id = $2)
               OR (k.blocker_id = $2 AND k.blocked_id = $1)
         ) AS linkable`,
    [ownerId, diverId],
  );
  if (row?.linkable !== true) {
    throw new InvalidReferenceError();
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
