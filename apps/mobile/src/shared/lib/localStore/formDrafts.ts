// The drafts of the dive form, in the diver's encrypted database only.
import { parseDiveDraft, serializeDiveDraft, type DiveDraft } from '@e-deep/client/dive-form';
import { syncIdKey } from '@e-deep/client/sync';

import type { SqlConnection } from '../db/connection';
import { inTransaction } from '../db/transaction';
import { textOf } from './rows';

/** The draft of a new dive: there is one at most. */
export const NEW_DIVE_DRAFT = 'new';

/** The draft of the changes to a dive: one per dive. */
export const editDraftKey = (diveId: string): string => syncIdKey(diveId);

/** Every call rejects with `ConnectionClosingError` once the session has ended, or with a SQLite error. */
export interface FormDrafts {
  /**
   * The draft of `key`, `null` without one. Every draft of no use any more is deleted first, whatever
   * its key: one that no longer reads, too old, of a new dive already in the log (the app stopped
   * between the save and `clear`), or of changes to a dive gone from it.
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
  const isInLog = async (eventId: string) =>
    (await connection.getFirstAsync('SELECT id_key FROM events WHERE id_key = ?', [
      syncIdKey(eventId),
    ])) !== null;
  const isUseful = async (key: string, draft: DiveDraft) =>
    key === NEW_DIVE_DRAFT ? !(await isInLog(draft.ids.eventId)) : isInLog(key);
  return {
    load: (key) =>
      inTransaction(connection, async () => {
        let found: DiveDraft | null = null;
        for (const row of await connection.getAllAsync(
          'SELECT draft_key, record FROM form_drafts',
          [],
        )) {
          const rowKey = textOf(row, 'draft_key');
          const draft = parseDiveDraft(textOf(row, 'record'), now());
          if (draft === null || !(await isUseful(rowKey, draft))) await remove(rowKey);
          else if (rowKey === key) found = draft;
        }
        return found;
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
