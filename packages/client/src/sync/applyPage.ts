import type { SyncPullResponse } from '@e-deep/shared';
import { retainedStateAfter } from './cursor';
import type { LocalStore, OutboxServerCopy } from './localStore';
import { upsertServedParticipation, withServedEvent, withServedParticipation } from './serverCopy';
import { mergeSiteIn } from './siteMerges';
import { syncIdKey } from './syncIds';

/** What one page changed locally. */
export interface AppliedPageCounts {
  /** Live rows written. */
  upserted: number;
  /** Tombstones applied, rows already absent included. */
  deleted: number;
  /** Rows left as they were, live or tombstone, because the outbox holds a local version. */
  held: number;
  levelsReplaced: boolean;
}

export interface ApplyPageOptions {
  /**
   * `false`: the last page does not write the state of the next cycle, the caller does (the full
   * resync, once its rebase is done). `true` by default.
   */
  retainState?: boolean | undefined;
  /**
   * The cursor the pull started from. The state is not retained once it has changed: a write of the
   * diver asked meanwhile for a full resync (`INITIAL_SYNC_STATE`), which must still take place.
   */
  startCursor?: string | null | undefined;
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
 * cycle written (unless `retainState` is `false`).
 *
 * The outbox has priority: a site, or a dive (its event and its participation), that has an entry
 * keeps its local version, blocked entries included; the next push settles it. The row served
 * becomes the entry's server copy instead, what abandoning the entry restores. The entries
 * themselves are never rewritten: a dive pushed on a merged site keeps its id, the server
 * redirects it (RG-36). A site deleted on the server stays while a held dive names it, as in
 * `rebaseOutbox`: the dive would have no site left to show. All or nothing; applying the same page
 * twice gives the same state.
 */
export function applyPage(
  store: LocalStore,
  page: SyncPullResponse,
  { retainState = true, startCursor }: ApplyPageOptions = {},
): Promise<AppliedPageCounts> {
  const sites = splitRows(page.sites);
  const buddies = splitRows(page.buddies);
  const events = splitRows(page.events);
  const participations = splitRows(page.participations);

  return store.transaction(async (tx) => {
    const outbox = await tx.listOutbox();
    const outboxIds = new Set(outbox.map(({ id }) => syncIdKey(id)));
    const namedSites = new Set(
      outbox.flatMap(({ change }) =>
        change.kind === 'dive' ? [syncIdKey(change.record.site.id)] : [],
      ),
    );
    const counts = { upserted: 0, deleted: 0, held: 0 };
    /**
     * Runs `write` and counts it, unless the outbox holds the record of `outboxId`: its entry then
     * takes the served row into its server copy (`served` of the copy it had).
     */
    const unlessHeld = async (
      outboxId: string | null,
      count: 'upserted' | 'deleted',
      write: () => Promise<void>,
      served: (copy: OutboxServerCopy) => OutboxServerCopy,
    ): Promise<void> => {
      const entry =
        outboxId !== null && outboxIds.has(syncIdKey(outboxId))
          ? await tx.readOutbox(outboxId)
          : null;
      if (entry === null) {
        await write();
        counts[count] += 1;
        return;
      }
      await tx.updateOutboxServerCopy(entry.id, served(entry.serverCopy));
      counts.held += 1;
    };

    for (const site of sites.live) {
      await unlessHeld(
        site.id,
        'upserted',
        () => tx.upsert('sites', site),
        () => ({ kind: 'site', row: site }),
      );
    }
    for (const buddy of buddies.live) {
      await tx.upsert('buddies', buddy);
      counts.upserted += 1;
    }
    for (const event of events.live) {
      await unlessHeld(
        event.id,
        'upserted',
        () => tx.upsert('events', event),
        (copy) => withServedEvent(copy, event),
      );
    }
    for (const participation of participations.live) {
      await unlessHeld(
        participation.eventId,
        'upserted',
        // A local participation of the same event under another id (a dive created on the device)
        // makes way for the server's.
        () => upsertServedParticipation(tx, participation),
        (copy) => withServedParticipation(copy, participation),
      );
    }

    for (const dead of participations.dead) {
      // A tombstone has no `eventId`: the local row tells which dive it belongs to.
      const local = await tx.read('participations', dead.id);
      await unlessHeld(
        local?.eventId ?? null,
        'deleted',
        () => tx.delete('participations', dead.id),
        (copy) => withServedParticipation(copy, dead),
      );
    }
    for (const dead of events.dead) {
      await unlessHeld(
        dead.id,
        'deleted',
        () => tx.delete('events', dead.id),
        (copy) => withServedEvent(copy, dead),
      );
    }
    for (const { id } of buddies.dead) {
      await tx.delete('buddies', id);
      counts.deleted += 1;
    }
    for (const dead of sites.dead) {
      const isHeld = outboxIds.has(syncIdKey(dead.id));
      if (dead.mergedIntoId !== null) {
        // Moving the local dives is no overwrite: done even when the site itself is held.
        if (isHeld) await tx.repointEvents(dead.id, dead.mergedIntoId);
      } else if (namedSites.has(syncIdKey(dead.id)) && !isHeld) {
        counts.held += 1;
        continue;
      }
      await unlessHeld(
        dead.id,
        'deleted',
        () =>
          dead.mergedIntoId === null
            ? tx.delete('sites', dead.id)
            : mergeSiteIn(tx, dead.id, dead.mergedIntoId),
        () => ({ kind: 'site', row: dead }),
      );
    }

    if (page.levels !== null) await tx.replaceLevels(page.levels);

    const retained = retainState ? retainedStateAfter(page) : null;
    const isAwaited =
      startCursor === undefined || (await tx.readSyncState()).cursor === startCursor;
    if (retained !== null && isAwaited) await tx.writeSyncState(retained);

    return { ...counts, levelsReplaced: page.levels !== null };
  });
}
