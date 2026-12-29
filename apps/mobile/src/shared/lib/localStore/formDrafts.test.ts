import { DRAFT_MAX_AGE_MS, type DiveDraft } from '@e-deep/client/dive-form';
import { syncEvent, validValues } from '@e-deep/client/testing';

import { migrateDatabase } from '../db/migrations';
import { createFormDrafts, NEW_DIVE_DRAFT, type FormDrafts } from './formDrafts';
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

const countRows = () => connection.getFirstAsync('SELECT count(*) AS n FROM form_drafts', []);

it('keeps one draft per key, the latest', async () => {
  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();
  await drafts.save(NEW_DIVE_DRAFT, { ...draft, values: validValues({ maxDepthM: '12' }) });
  await drafts.save(NEW_DIVE_DRAFT, draft);
  await drafts.save('edit:e2', draft);

  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toEqual(draft);
  await drafts.clear(NEW_DIVE_DRAFT);
  await expect(drafts.load(NEW_DIVE_DRAFT)).resolves.toBeNull();
  await expect(drafts.load('edit:e2')).resolves.toEqual(draft);
});

it('deletes a draft whose dive is already in the log', async () => {
  await createSqliteLocalStore(connection).transaction((tx) =>
    tx.upsert('events', syncEvent('e1', 's1')),
  );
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
