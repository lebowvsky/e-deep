import type { SyncPullResponse } from '@e-deep/shared';
import { retainedStateAfter } from './cursor';
import type { LocalStore } from './localStore';

/** What one page changed locally. */
export interface AppliedPageCounts {
  /** Live rows written. */
  upserted: number;
  /** Tombstones applied, rows already absent included. */
  deleted: number;
  levelsReplaced: boolean;
}

type Row = { deletedAt: string | null };
type LiveOf<R extends Row> = Extract<R, { deletedAt: null }>;
type TombstoneOf<R extends Row> = Exclude<R, { deletedAt: null }>;

const isLive = <R extends Row>(row: R): row is LiveOf<R> => row.deletedAt === null;
const isTombstone = <R extends Row>(row: R): row is TombstoneOf<R> => row.deletedAt !== null;

/** Splits the rows of a table into live records and tombstones, order kept. */
function splitRows<R extends Row>(
  rows: readonly R[],
): { live: LiveOf<R>[]; dead: TombstoneOf<R>[] } {
  return { live: rows.filter(isLive), dead: rows.filter(isTombstone) };
}

/**
 * Applies one page of `GET /api/sync/pull` in one local transaction (§2.4): live rows upserted
 * parents first (sites → buddies → events → participations), tombstones removed children first
 * (participations → events → buddies → sites), a merged site's local events moved to its target
 * before it goes, the levels replaced when served, and on the last page the state of the next
 * cycle written. All or nothing; applying the same page twice gives the same state.
 */
export function applyPage(store: LocalStore, page: SyncPullResponse): Promise<AppliedPageCounts> {
  const sites = splitRows(page.sites);
  const buddies = splitRows(page.buddies);
  const events = splitRows(page.events);
  const participations = splitRows(page.participations);

  return store.transaction(async (tx) => {
    for (const site of sites.live) await tx.upsert('sites', site);
    for (const buddy of buddies.live) await tx.upsert('buddies', buddy);
    for (const event of events.live) await tx.upsert('events', event);
    for (const participation of participations.live) {
      await tx.upsert('participations', participation);
    }

    for (const { id } of participations.dead) await tx.delete('participations', id);
    for (const { id } of events.dead) await tx.delete('events', id);
    for (const { id } of buddies.dead) await tx.delete('buddies', id);
    for (const { id, mergedIntoId } of sites.dead) {
      if (mergedIntoId !== null) await tx.repointEvents(id, mergedIntoId);
      await tx.delete('sites', id);
    }

    if (page.levels !== null) await tx.replaceLevels(page.levels);

    const retained = retainedStateAfter(page);
    if (retained !== null) await tx.writeSyncState(retained);

    return {
      upserted:
        sites.live.length + buddies.live.length + events.live.length + participations.live.length,
      deleted:
        sites.dead.length + buddies.dead.length + events.dead.length + participations.dead.length,
      levelsReplaced: page.levels !== null,
    };
  });
}
