import type { SyncPullResponse } from '@e-deep/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { DiverId } from '../../common/auth/diver-id';
import { queryRows } from '../../common/database/query-rows';
import { syncInstantSql } from '../../common/database/sync-instant-sql';
import { toSyncInstant, type SyncInstant } from '../../common/sync/sync-instant';
import { assertInstantWithinPurgeHorizon } from '../../common/sync/sync-rules';
import { SYNC_SETTINGS, type SyncSettings } from '../../common/sync/sync-settings';
import type { PullPage, SyncCursor } from '../../common/sync/sync.types';
import { BuddiesService } from '../buddies/buddies.service';
import { CertificationLevelsService } from '../certification-levels/certification-levels.service';
import { DiveSitesService } from '../dive-sites/dive-sites.service';
import { DivesService } from '../dives/dives.service';
import {
  effectiveTableCursors,
  encodeSyncCursor,
  type SyncPullCursor,
  type SyncTable,
} from './sync-cursor';
import {
  toSyncBuddy,
  toSyncEvent,
  toSyncLevel,
  toSyncParticipation,
  toSyncSite,
} from './sync-pull.mapper';

/** The clock of the page's transaction and the latest change of the levels, at the microsecond. */
interface SnapshotClock {
  readonly server_time: string;
  readonly levels_at: string | null;
}

/** What a table contributes to a page. */
interface TableRead<R> {
  readonly rows: R[];
  /**
   * Cursor of the last row read. When the table was read and returned nothing, the incoming
   * sub-cursor as the client sent it (never the rewound one: stored, the next session would rewind
   * it again and drift back by a window each time). When the table was not read, the sub-cursor
   * this page would have read from (rewound on a `start` page), so the `continue` page reads it
   * from there.
   */
  readonly cursor: SyncCursor | null;
  /** No row left after this page in the snapshot. */
  readonly exhausted: boolean;
}

/**
 * The sync pull (D-40): one page = one `REPEATABLE READ` transaction, so that every table is read
 * in the same snapshot. Tables in the order of D-03 (sites, buddies, events, participations) under
 * a common budget; a table is read only when every table before it is exhausted in this snapshot,
 * so that a row never arrives before the rows it references. Every read filters by the diver in
 * SQL; the cursor only says where to resume. Nothing here is logged (ARCHITECTURE §9, D54).
 */
@Injectable()
export class SyncPullService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(SYNC_SETTINGS) private readonly settings: SyncSettings,
    private readonly sites: DiveSitesService,
    private readonly buddies: BuddiesService,
    private readonly dives: DivesService,
    private readonly levels: CertificationLevelsService,
  ) {}

  /**
   * One page for `diverId`, from `cursor` (`null`: from the start, a full sync).
   *
   * @param limit 1 to `MAX_PULL_LIMIT` rows over the four tables (checked by the caller).
   * @throws {FullSyncRequiredError} when the cursor was issued before the purge horizon.
   */
  pull(diverId: DiverId, cursor: SyncPullCursor | null, limit: number): Promise<SyncPullResponse> {
    return this.dataSource.transaction('REPEATABLE READ', (manager) =>
      this.pullIn(manager, diverId, cursor, limit),
    );
  }

  private async pullIn(
    manager: EntityManager,
    diverId: DiverId,
    cursor: SyncPullCursor | null,
    limit: number,
  ): Promise<SyncPullResponse> {
    const { serverTime, levelsAt } = await readSnapshotClock(manager);
    if (cursor !== null) {
      assertInstantWithinPurgeHorizon(cursor.issuedAt, serverTime, this.settings.purgeHorizonDays);
    }
    const from = cursor === null ? null : effectiveTableCursors(cursor);

    let budget = limit;
    let upstreamExhausted = true;
    /** Reads `table` when every table before it is exhausted and the budget allows it. */
    const readTable = async <T, R>(
      table: SyncTable,
      pull: (sub: SyncCursor | null, pageLimit: number) => Promise<PullPage<T>>,
      map: (item: PullPage<T>['items'][number]) => R,
    ): Promise<TableRead<R>> => {
      const sub = from?.[table] ?? null;
      if (!upstreamExhausted || budget === 0) {
        upstreamExhausted = false;
        return { rows: [], cursor: sub, exhausted: false };
      }
      const page = await pull(sub, budget);
      budget -= page.items.length;
      const exhausted = page.nextCursor === null;
      upstreamExhausted = exhausted;
      const unread = cursor === null ? null : cursor.tables[table];
      return { rows: page.items.map(map), cursor: page.lastCursor ?? unread, exhausted };
    };

    const sites = await readTable(
      'sites',
      (sub, pageLimit) => this.sites.pullIn(manager, diverId, sub, pageLimit),
      toSyncSite,
    );
    const buddies = await readTable(
      'buddies',
      (sub, pageLimit) => this.buddies.pullIn(manager, diverId, sub, pageLimit),
      toSyncBuddy,
    );
    const events = await readTable(
      'events',
      (sub, pageLimit) => this.dives.pullEventsIn(manager, diverId, sub, pageLimit),
      toSyncEvent,
    );
    const participations = await readTable(
      'participations',
      (sub, pageLimit) => this.dives.pullParticipationsIn(manager, diverId, sub, pageLimit),
      toSyncParticipation,
    );

    const hasMore = !participations.exhausted;
    const levelsChanged = cursor === null || cursor.levelsAt !== levelsAt;
    const levels = levelsChanged ? (await this.levels.findAllIn(manager)).map(toSyncLevel) : null;

    return {
      sites: sites.rows,
      buddies: buddies.rows,
      events: events.rows,
      participations: participations.rows,
      levels,
      nextCursor: encodeSyncCursor({
        phase: hasMore ? 'continue' : 'start',
        issuedAt: hasMore ? sessionIssuedAt(cursor, serverTime) : serverTime,
        levelsAt,
        tables: {
          sites: sites.cursor,
          buddies: buddies.cursor,
          events: events.cursor,
          participations: participations.cursor,
        },
      }),
      hasMore,
      serverTime,
    };
  }
}

/**
 * `issuedAt` of a `continue` cursor: the instant its sub-cursors are known to be up to date with,
 * checked against the purge horizon by every page of the session. On the first page of a full sync
 * (no cursor), this page's `serverTime`. Otherwise the incoming `issuedAt`, kept for the whole
 * session: the sub-cursors of the tables not read yet still date from the previous session (a
 * `start` cursor) and the tombstones they have to reach are only guaranteed unpurged while that
 * instant is within the horizon. A fresh `issuedAt` would let a session spanning the horizon miss
 * them. Only the page that ends the session issues `serverTime`.
 */
function sessionIssuedAt(cursor: SyncPullCursor | null, serverTime: SyncInstant): SyncInstant {
  return cursor === null ? serverTime : cursor.issuedAt;
}

/**
 * `now()` of the transaction (its start: the page's `serverTime`) and the latest `updated_at` of the
 * certification levels (never deleted: a change always advances it), as `SyncInstant`s.
 */
async function readSnapshotClock(
  manager: EntityManager,
): Promise<{ serverTime: SyncInstant; levelsAt: SyncInstant | null }> {
  const [row] = await queryRows<SnapshotClock>(
    manager,
    `SELECT ${syncInstantSql('now()')} AS server_time,
            (SELECT ${syncInstantSql('max(updated_at)')} FROM certification_levels) AS levels_at`,
    [],
  );
  if (row === undefined) {
    throw new Error('No snapshot clock');
  }
  return {
    serverTime: toSyncInstant(row.server_time),
    levelsAt: row.levels_at === null ? null : toSyncInstant(row.levels_at),
  };
}
