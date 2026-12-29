// The full resync (§2.4): asked by a `409 full-sync-required` of the push or the pull (a device
// that stayed offline past the purge horizon, D55), and run as the first pull of a device.
import type { SyncPullResponse } from '@e-deep/shared';
import type { AppliedPageCounts } from './applyPage';
import { INITIAL_SYNC_STATE, retainedStateAfter, type SyncState } from './cursor';
import type { LocalStore, LocalStoreTransaction, OutboxEntry, SyncTable } from './localStore';
import { baseUpdatedAtOf } from './outbox';
import { syncIdKey } from './syncIds';
import { pullAll, type PullSummary } from './pull';
import type { SyncApi } from './syncApi';

/** The ids a full pull served, per table, live rows and tombstones alike, as `syncIdKey`s. */
export type ServedIds = { [T in SyncTable]: Set<string> };

const emptyServedIds = (): ServedIds => ({
  sites: new Set(),
  buddies: new Set(),
  events: new Set(),
  participations: new Set(),
});

function collectIds(served: ServedIds, page: SyncPullResponse): void {
  for (const table of ['sites', 'buddies', 'events', 'participations'] as const) {
    for (const { id } of page[table]) served[table].add(syncIdKey(id));
  }
}

/** What the rebase did. */
export interface RebaseResult {
  /** Local rows removed: absent from the server, and held by no outbox entry. */
  deleted: number;
  /**
   * Entries dropped because the record they edit no longer exists on the server (purged). Their local
   * rows are removed with the others. An edited dive leaves a `purged` draft, written in the same
   * transaction: the diver is told what was lost even if the app stops here.
   */
  abandoned: OutboxEntry[];
}

/**
 * After a full pull that served `served`, in one transaction: rebases the outbox, then removes the
 * local rows the server no longer has (§2.4).
 * - An entry built on a server version (`baseUpdatedAt` set) whose record was not served at all
 *   is abandoned. One whose record was served as a tombstone stays: its push answers a
 *   `stale-restore` or a conflict, and the diver chooses. A creation (`baseUpdatedAt: null`) stays.
 * - The server copy of an entry that stays is the full pull's: the rows it served (`applyPage`
 *   wrote them into the entry), or none for a creation it did not serve.
 * - A local row not served is removed unless the outbox still holds it (a site, or a dive: its
 *   event and participation), or a held dive names it (its site, its buddies).
 */
export async function rebaseOutbox(
  tx: LocalStoreTransaction,
  served: ServedIds,
): Promise<RebaseResult> {
  const abandoned: OutboxEntry[] = [];
  const held: OutboxEntry[] = [];
  for (const entry of await tx.listOutbox()) {
    const table = entry.change.kind === 'site' ? 'sites' : 'events';
    if (served[table].has(syncIdKey(entry.id))) {
      // Its server copy is the one the full pull served (`applyPage`).
      held.push(entry);
    } else if (baseUpdatedAtOf(entry.change) !== null) {
      await tx.removeOutbox(entry.id, entry.seq);
      abandoned.push(entry);
      const { id, change, writtenAt } = entry;
      if (change.kind === 'dive') {
        await tx.putConflictDraft({ id, change, reason: 'purged', current: null, writtenAt });
      } else {
        // A deletion has nothing left to tell: the dive is gone, whatever came before it.
        await tx.removeConflictDraft(id);
      }
    } else {
      // A creation the server does not have (any more): no server version to restore.
      await tx.updateOutboxServerCopy(entry.id, null);
      held.push(entry);
    }
  }

  const heldIds = new Set(held.map(({ id }) => syncIdKey(id)));
  const namedSites = new Set<string>();
  const namedBuddies = new Set<string>();
  for (const { change } of held) {
    if (change.kind !== 'dive') continue;
    namedSites.add(syncIdKey(change.record.site.id));
    for (const buddy of change.record.buddies) namedBuddies.add(syncIdKey(buddy.id));
  }

  let deleted = 0;
  /**
   * Removes the rows of `table` absent from `served`, except those `keep` holds (`keep` gets the
   * row's id as the store lists it, and its `syncIdKey`).
   */
  const removeAbsent = async (
    table: SyncTable,
    keep: (id: string, key: string) => boolean | Promise<boolean>,
  ): Promise<void> => {
    for (const id of await tx.listIds(table)) {
      const key = syncIdKey(id);
      if (served[table].has(key) || (await keep(id, key))) continue;
      await tx.delete(table, id);
      deleted += 1;
    }
  };
  // Children first, as the tombstones of a page.
  await removeAbsent('participations', async (id) => {
    const participation = await tx.read('participations', id);
    return participation !== null && heldIds.has(syncIdKey(participation.eventId));
  });
  await removeAbsent('events', (_id, key) => heldIds.has(key));
  await removeAbsent('buddies', (_id, key) => namedBuddies.has(key));
  await removeAbsent('sites', (_id, key) => heldIds.has(key) || namedSites.has(key));

  return { deleted, abandoned };
}

/** What a full resync did, pages applied before a stop included. */
export interface ResyncSummary extends RebaseResult {
  pull: PullSummary;
}

export type ResyncOutcome =
  | { kind: 'completed'; summary: ResyncSummary }
  | { kind: 'client-outdated'; summary: ResyncSummary };

export interface FullResyncOptions {
  api: SyncApi;
  store: LocalStore;
  /** Rows per page; the server's default when left out. */
  limit?: number | undefined;
  /** Called with each page once it is applied, and what it changed. */
  onPage?: ((page: SyncPullResponse, counts: AppliedPageCounts) => void) | undefined;
}

/**
 * The full resync (§2.4): the retained state is reset, every page pulled from the start (the
 * outbox keeps priority over them), then in one transaction the outbox rebased, the local rows the
 * server no longer has removed (`rebaseOutbox`) and the state of the next cycle retained. Cut
 * short, it leaves no retained state: the next cycle starts it again. The caller pushes next.
 *
 * @throws Error when the pull from the start answers `full-sync-required`; any error of the pull
 *   as is.
 */
export async function fullResync({
  api,
  store,
  limit,
  onPage,
}: FullResyncOptions): Promise<ResyncOutcome> {
  await store.transaction((tx) => tx.writeSyncState(INITIAL_SYNC_STATE));
  const served = emptyServedIds();
  // Written by `onPage`: a holder, since the compiler does not follow assignments in a callback.
  const last: { retained: SyncState | null } = { retained: null };

  const outcome = await pullAll({
    api,
    store,
    limit,
    retainState: false,
    onPage: (page, counts) => {
      collectIds(served, page);
      last.retained = retainedStateAfter(page);
      onPage?.(page, counts);
    },
  });
  if (outcome.kind === 'client-outdated') {
    return {
      kind: 'client-outdated',
      summary: { pull: outcome.summary, deleted: 0, abandoned: [] },
    };
  }
  if (outcome.kind === 'full-sync-required') {
    throw new Error('A pull from the start cannot be past the purge horizon.');
  }

  const rebase = await store.transaction(async (tx) => {
    const result = await rebaseOutbox(tx, served);
    if (last.retained !== null) await tx.writeSyncState(last.retained);
    return result;
  });
  return { kind: 'completed', summary: { pull: outcome.summary, ...rebase } };
}
