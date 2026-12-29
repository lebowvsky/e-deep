// The drafts of the dive form, in the diver's encrypted database only.
import { parseDiveDraft, serializeDiveDraft, type DiveDraft } from '@e-deep/client/dive-form';
import { syncIdKey } from '@e-deep/client/sync';

import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import { textOf } from './rows';

/** The draft of a new dive: there is one at most. */
export const NEW_DIVE_DRAFT = 'new';

/** Every call rejects with `ConnectionClosingError` once the session has ended, or with a SQLite error. */
export interface FormDrafts {
  /**
   * The draft of `key`, `null` without one. A draft that no longer reads, too old, or whose dive is
   * already in the log (the app stopped between the save and `clear`) is deleted instead.
   */
  load: (key: string) => Promise<DiveDraft | null>;
  save: (key: string, draft: DiveDraft) => Promise<void>;
  clear: (key: string) => Promise<void>;
}

export function createFormDrafts(
  connection: SqlConnection,
  now: () => number = Date.now,
): FormDrafts {
  const remove = (key: string) =>
    connection.runAsync('DELETE FROM form_drafts WHERE draft_key = ?', [key]);
  return {
    load: (key) =>
      inTransaction(connection, async () => {
        const row = await connection.getFirstAsync(
          'SELECT record FROM form_drafts WHERE draft_key = ?',
          [key],
        );
        if (row === null) return null;
        const draft = parseDiveDraft(textOf(row, 'record'), now());
        const saved =
          draft === null
            ? null
            : await connection.getFirstAsync('SELECT id_key FROM events WHERE id_key = ?', [
                syncIdKey(draft.ids.eventId),
              ]);
        if (draft !== null && saved === null) return draft;
        await remove(key);
        return null;
      }),
    save: (key, draft) =>
      inTransaction(connection, async () => {
        await connection.runAsync(
          `INSERT INTO form_drafts (draft_key, record) VALUES (?, ?)
           ON CONFLICT (draft_key) DO UPDATE SET record = excluded.record`,
          [key, serializeDiveDraft(draft)],
        );
      }),
    clear: (key) =>
      inTransaction(connection, async () => {
        await remove(key);
      }),
  };
}
