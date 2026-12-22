import type { SyncBuddyRecord, SyncSiteRecord } from '@e-deep/shared';

import type { SqlConnection } from '@/shared/lib/db/connection';
import { createSqliteLocalStore } from '@/shared/lib/localStore/sqliteLocalStore';

const ID = 'dev-check';
const WRITTEN_AT = '2026-12-01T10:00:00.000001Z';
const STAMPED_AT = '2026-12-02T10:00:00.000002Z';
const BUDDY: SyncBuddyRecord = {
  id: ID,
  firstName: 'Dev',
  lastName: 'Check',
  certificationLevelId: null,
  updatedAt: WRITTEN_AT,
  deletedAt: null,
};
const SITE: SyncSiteRecord = {
  id: ID,
  name: 'Dev',
  locality: null,
  region: null,
  area: null,
  latitude: null,
  longitude: null,
  type: null,
  depthMinM: null,
  depthMaxM: null,
  accessNotes: null,
  createdVia: 'quick',
  updatedAt: WRITTEN_AT,
  deletedAt: null,
};

/** Rolls the check back; anything else that rejects is a real failure. */
class RollbackCheck extends Error {}

/**
 * What Jest cannot tell, its SQLite being Node's: the local store works on the device's SQLCipher
 * (JSON functions, draw of `seq`, rollback). Leaves nothing behind.
 */
export async function checkLocalStore(connection: SqlConnection): Promise<boolean> {
  const store = createSqliteLocalStore(connection);
  let worked = false;
  try {
    await store.transaction(async (tx) => {
      await tx.upsert('buddies', BUDDY);
      const ids = await tx.listIds('buddies');
      await tx.upsert('sites', SITE);
      await tx.stampUpdatedAt('sites', ID, STAMPED_AT);
      const site = await tx.read('sites', ID);
      const seq = await tx.putOutbox({
        id: ID,
        change: { kind: 'dive-delete', id: ID, baseUpdatedAt: WRITTEN_AT },
        serverCopy: null,
        sent: false,
        deleteAfterCreation: false,
      });
      await tx.delete('buddies', ID);
      worked =
        ids.includes(ID) &&
        site?.updatedAt === STAMPED_AT &&
        (await tx.removeOutbox(ID, seq)) &&
        (await tx.read('buddies', ID)) === null;
      throw new RollbackCheck();
    });
  } catch (error) {
    if (!(error instanceof RollbackCheck)) throw error;
  }
  return worked && (await store.transaction((tx) => tx.read('sites', ID))) === null;
}
