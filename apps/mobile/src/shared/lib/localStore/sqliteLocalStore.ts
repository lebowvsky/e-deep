// The local base of the sync protocol (`LocalStore` of @e-deep/client/sync) over the diver's
// SQLCipher database. The schema is in `../db/migrations.ts`; no rule of the protocol lives here.
import {
  INITIAL_SYNC_STATE,
  syncIdKey as key,
  withBaseUpdatedAt,
  type LocalStore,
  type LocalStoreTransaction,
  type OutboxEntry,
  type SyncRecordByTable,
  type SyncTable,
} from '@e-deep/client/sync';

import type { SqlConnection, SqlValue } from '@/shared/lib/db/connection';
import { inTransaction } from '@/shared/lib/db/transaction';

import {
  columnOf,
  integerOf,
  isSiteMerge,
  isStoredBlockReason,
  isStoredChange,
  isStoredServerCopy,
  jsonOf,
  nullableJsonOf,
  nullableTextOf,
  RECORD_GUARDS,
  textOf,
  toConflictDraft,
} from './rows';

const jsonOrNull = (value: object | null): string | null =>
  value === null ? null : JSON.stringify(value);

function toOutboxEntry(row: unknown): OutboxEntry {
  return {
    id: textOf(row, 'id_key'),
    seq: integerOf(row, 'seq'),
    change: jsonOf(row, 'change', isStoredChange),
    blocked: nullableJsonOf(row, 'blocked', isStoredBlockReason),
    serverCopy: nullableJsonOf(row, 'server_copy', isStoredServerCopy),
    sent: integerOf(row, 'sent') === 1,
    deleteAfterCreation: integerOf(row, 'delete_after_creation') === 1,
    writtenAt: columnOf(row, 'written_at') === null ? null : integerOf(row, 'written_at'),
  };
}

/** The writes of each table: its key columns, then its record. */
const UPSERTS: {
  [T in SyncTable]: { sql: string; params: (record: SyncRecordByTable[T]) => SqlValue[] };
} = {
  sites: {
    sql: `INSERT INTO sites (id_key, record) VALUES (?, ?)
          ON CONFLICT (id_key) DO UPDATE SET record = excluded.record`,
    params: (site) => [key(site.id), JSON.stringify(site)],
  },
  buddies: {
    sql: `INSERT INTO buddies (id_key, record) VALUES (?, ?)
          ON CONFLICT (id_key) DO UPDATE SET record = excluded.record`,
    params: (buddy) => [key(buddy.id), JSON.stringify(buddy)],
  },
  events: {
    sql: `INSERT INTO events (id_key, site_key, started_at_utc, record) VALUES (?, ?, ?, ?)
          ON CONFLICT (id_key) DO UPDATE SET
            site_key = excluded.site_key,
            started_at_utc = excluded.started_at_utc,
            record = excluded.record`,
    params: (event) => [
      key(event.id),
      key(event.siteId),
      new Date(event.startedAt).toISOString(),
      JSON.stringify(event),
    ],
  },
  participations: {
    sql: `INSERT INTO participations (id_key, event_key, record) VALUES (?, ?, ?)
          ON CONFLICT (id_key) DO UPDATE SET
            event_key = excluded.event_key,
            record = excluded.record`,
    params: (participation) => [
      key(participation.id),
      key(participation.eventId),
      JSON.stringify(participation),
    ],
  },
};

/** The operations of one transaction, already begun on `connection`. */
function transactionOn(connection: SqlConnection, now: () => number | null): LocalStoreTransaction {
  const run = async (sql: string, ...params: SqlValue[]): Promise<number> =>
    (await connection.runAsync(sql, params)).changes;
  const first = (sql: string, ...params: SqlValue[]) => connection.getFirstAsync(sql, params);
  const all = (sql: string, ...params: SqlValue[]) => connection.getAllAsync(sql, params);

  async function upsert<T extends SyncTable>(
    table: T,
    record: SyncRecordByTable[T],
  ): Promise<void> {
    const { sql, params } = UPSERTS[table];
    await run(sql, ...params(record));
  }

  /** Takes a deleted buddy out of the participations that name it. */
  async function forgetBuddy(id: string): Promise<void> {
    const rows = await all(
      `SELECT record FROM participations
        WHERE EXISTS (SELECT 1 FROM json_each(record, '$.buddyIds') WHERE lower(value) = ?)`,
      key(id),
    );
    for (const row of rows) {
      const participation = jsonOf(row, 'record', RECORD_GUARDS.participations);
      await upsert('participations', {
        ...participation,
        buddyIds: participation.buddyIds.filter((buddyId) => key(buddyId) !== key(id)),
      });
    }
  }

  async function readOutbox(id: string): Promise<OutboxEntry | null> {
    const row = await first('SELECT * FROM outbox WHERE id_key = ?', key(id));
    return row === null ? null : toOutboxEntry(row);
  }

  return {
    async read<T extends SyncTable>(table: T, id: string): Promise<SyncRecordByTable[T] | null> {
      const row = await first(`SELECT record FROM ${table} WHERE id_key = ?`, key(id));
      return row === null ? null : jsonOf(row, 'record', RECORD_GUARDS[table]);
    },
    async readParticipationOf(eventId) {
      const row = await first(
        'SELECT record FROM participations WHERE event_key = ? ORDER BY rowid',
        key(eventId),
      );
      return row === null ? null : jsonOf(row, 'record', RECORD_GUARDS.participations);
    },
    async listIds(table) {
      const rows = await all(`SELECT json_extract(record, '$.id') AS id FROM ${table}`);
      return rows.map((row) => textOf(row, 'id'));
    },
    upsert,
    async delete(table, id) {
      await run(`DELETE FROM ${table} WHERE id_key = ?`, key(id));
      if (table === 'events') await run('DELETE FROM participations WHERE event_key = ?', key(id));
      if (table === 'buddies') await forgetBuddy(id);
    },
    async stampUpdatedAt(table, id, updatedAt) {
      const stamped = `SET record = json_set(record, '$.updatedAt', ?)`;
      const changes = await run(`UPDATE ${table} ${stamped} WHERE id_key = ?`, updatedAt, key(id));
      if (table === 'events' && changes > 0) {
        await run(`UPDATE participations ${stamped} WHERE event_key = ?`, updatedAt, key(id));
      }
    },
    async repointEvents(fromSiteId, toSiteId) {
      await run(
        `UPDATE events SET site_key = ?, record = json_set(record, '$.siteId', ?)
          WHERE site_key = ?`,
        key(toSiteId),
        toSiteId,
        key(fromSiteId),
      );
    },
    async replaceLevels(levels) {
      await run('DELETE FROM levels');
      for (const [position, level] of levels.entries()) {
        await run(
          'INSERT INTO levels (position, record) VALUES (?, ?)',
          position,
          JSON.stringify(level),
        );
      }
    },
    async readSyncState() {
      const row = await first('SELECT cursor, last_pulled_at FROM sync_state');
      if (row === null) return { ...INITIAL_SYNC_STATE };
      return {
        cursor: nullableTextOf(row, 'cursor'),
        lastPulledAt: nullableTextOf(row, 'last_pulled_at'),
      };
    },
    async writeSyncState({ cursor, lastPulledAt }) {
      await run(
        'INSERT OR REPLACE INTO sync_state (id, cursor, last_pulled_at) VALUES (1, ?, ?)',
        cursor,
        lastPulledAt,
      );
    },

    readOutbox,
    async listOutbox() {
      return (await all('SELECT * FROM outbox ORDER BY seq')).map(toOutboxEntry);
    },
    async putOutbox({ id, change, serverCopy, sent, deleteAfterCreation }) {
      // Deleted then inserted, not updated: only an insertion draws a new `seq`.
      await run('DELETE FROM outbox WHERE id_key = ?', key(id));
      const row = await first(
        `INSERT INTO outbox (id_key, change, blocked, server_copy, sent, delete_after_creation, written_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?) RETURNING seq`,
        key(id),
        JSON.stringify(change),
        jsonOrNull(serverCopy),
        Number(sent),
        Number(deleteAfterCreation),
        now(),
      );
      return integerOf(row, 'seq');
    },
    async removeOutbox(id, seq) {
      return (await run('DELETE FROM outbox WHERE id_key = ? AND seq = ?', key(id), seq)) > 0;
    },
    async markOutboxBlocked(id, seq, reason) {
      const sql = 'UPDATE outbox SET blocked = ? WHERE id_key = ? AND seq = ?';
      return (await run(sql, JSON.stringify(reason), key(id), seq)) > 0;
    },
    async markOutboxSent(id, seq) {
      return (
        (await run('UPDATE outbox SET sent = 1 WHERE id_key = ? AND seq = ?', key(id), seq)) > 0
      );
    },
    async updateOutboxBase(id, baseUpdatedAt) {
      const entry = await readOutbox(id);
      if (entry === null) return;
      const change = withBaseUpdatedAt(entry.change, baseUpdatedAt);
      await run('UPDATE outbox SET change = ? WHERE id_key = ?', JSON.stringify(change), key(id));
    },
    async updateOutboxServerCopy(id, serverCopy) {
      await run(
        'UPDATE outbox SET server_copy = ? WHERE id_key = ?',
        jsonOrNull(serverCopy),
        key(id),
      );
    },

    async listConflictDrafts() {
      const rows = await all('SELECT draft FROM conflict_drafts');
      return rows.map((row) => toConflictDraft(row, 'draft'));
    },
    async putConflictDraft(draft) {
      await run(
        'INSERT OR REPLACE INTO conflict_drafts (id_key, draft) VALUES (?, ?)',
        key(draft.id),
        JSON.stringify(draft),
      );
    },
    async removeConflictDraft(id) {
      await run('DELETE FROM conflict_drafts WHERE id_key = ?', key(id));
    },

    async listSiteMerges() {
      const rows = await all('SELECT record FROM site_merges ORDER BY position');
      return rows.map((row) => jsonOf(row, 'record', isSiteMerge));
    },
    async putSiteMerge(merge) {
      await run(
        `INSERT INTO site_merges (id_key, into_key, record) VALUES (?, ?, ?)
         ON CONFLICT (id_key) DO UPDATE SET into_key = excluded.into_key, record = excluded.record`,
        key(merge.id),
        key(merge.intoId),
        JSON.stringify(merge),
      );
    },
    async removeSiteMerge(id) {
      await run('DELETE FROM site_merges WHERE id_key = ?', key(id));
    },
  };
}

/**
 * `connection` for one transaction: once it has ended, a handle kept by mistake fails instead of
 * writing outside any transaction.
 */
function scopedTo(connection: SqlConnection): { scoped: SqlConnection; end: () => void } {
  let open = true;
  const within = <T>(access: () => Promise<T>): Promise<T> =>
    open ? access() : Promise.reject(new Error('The transaction has ended.'));
  return {
    scoped: {
      execAsync: (sql) => within(() => connection.execAsync(sql)),
      runAsync: (sql, params) => within(() => connection.runAsync(sql, params)),
      getFirstAsync: (sql, params) => within(() => connection.getFirstAsync(sql, params)),
      getAllAsync: (sql, params) => within(() => connection.getAllAsync(sql, params)),
    },
    end: () => {
      open = false;
    },
  };
}

/** The `LocalStore` of the database opened (and migrated) by `openDiverDatabase`; `now` dates the entries. */
export function createSqliteLocalStore(
  connection: SqlConnection,
  now: () => number | null = Date.now,
): LocalStore {
  return {
    transaction: (work) =>
      inTransaction(connection, async () => {
        const { scoped, end } = scopedTo(connection);
        try {
          return await work(transactionOn(scoped, now));
        } finally {
          end();
        }
      }),
  };
}
