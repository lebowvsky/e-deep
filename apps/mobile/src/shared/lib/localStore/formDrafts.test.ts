import { DRAFT_MAX_AGE_MS, type DiveDraft } from '@e-deep/client/dive-form';
import { syncEvent, T1, validValues } from '@e-deep/client/testing';

import { migrateDatabase } from '../db/migrations';
import { createFormDrafts, editDraftKey, NEW_DIVE_DRAFT, type FormDrafts } from './formDrafts';
import { createSqliteLocalStore } from './sqliteLocalStore';
import { openNodeConnection } from './testing/nodeConnection';

const SAVED_AT = Date.parse('2026-04-09T10:42:00Z');
const draft: DiveDraft = {
  values: validValues(),
  ids: { eventId: 'E1', newSiteId: 's9' },
  savedAt: SAVED_AT,
};

let connection: ReturnType<typeof openNodeConnection>;
let now: number;
let drafts: FormDrafts;

beforeEach(async () => {
  connection = openNodeConnection();
  await migrateDatabase(connection);
  now = SAVED_AT;
  drafts = createFormDrafts(connection, () => now);
});
afterEach(() => connection.close());

const addDive = (id: string) =>
  createSqliteLocalStore(connection).transaction((tx) => tx.upsert('events', syncEvent(id, 's1')));
const countRows = () => connection.getFirstAsync('SELECT count(*) AS n FROM form_drafts', []);

it('keeps one draft per key, the latest', async () => {
  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();
  await drafts.save(NEW_DIVE_DRAFT, { ...draft, values: validValues({ maxDepthM: '12' }) });
  await drafts.save(NEW_DIVE_DRAFT, draft);
  const edit = { ...draft, origin: { values: draft.values, baseUpdatedAt: T1 } };
  await addDive('e2');
  await drafts.save(editDraftKey('E2'), edit);

  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toEqual(draft);
  await drafts.clear(NEW_DIVE_DRAFT);
  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();
  await expect(drafts.load(editDraftKey('e2'))).resolves.toEqual(edit);
});

it('deletes the changes to a dive gone from the log, whichever draft is asked for', async () => {
  await drafts.save(editDraftKey('gone'), draft);

  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();
  expect(await countRows()).toEqual({ n: 0 });
});

it('deletes a draft whose dive is already in the log', async () => {
  await addDive('e1');
  await drafts.save(NEW_DIVE_DRAFT, draft);

  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();
  expect(await countRows()).toEqual({ n: 0 });
});

it('deletes a draft too old, or that no longer reads', async () => {
  await drafts.save(NEW_DIVE_DRAFT, draft);
  now = SAVED_AT + DRAFT_MAX_AGE_MS + 1;
  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();

  await connection.runAsync('INSERT INTO form_drafts (draft_key, record) VALUES (?, ?)', [
    'new',
    '{',
  ]);
  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();
  expect(await countRows()).toEqual({ n: 0 });
});
