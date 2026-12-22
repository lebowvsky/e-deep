import { useCallback, useEffect, useState } from 'react';

import {
  databaseBackupStatus,
  openDiverDatabase,
  readCipherVersion,
} from '@/shared/lib/db/database';
import { purgeLocalData } from '@/shared/lib/db/purge';

import { checkLocalStore } from './checkLocalStore';

/** A fixed development diver (UUIDv7): its database is `diver-<id>.db`, to inspect with sqlite3. */
export const DEV_DIVER_ID = '0193f3a8-7c2e-7a41-9b2d-5e8f1c3a6d40';

export type DevDatabaseState =
  | { status: 'opening' }
  | {
      status: 'open';
      cipherVersion: string;
      /** The local store reads and writes this database (`checkLocalStore`). */
      storeWorks: boolean;
      directory: string;
      excludedFromBackup: boolean | null;
    }
  | { status: 'failed'; errorName: string }
  | { status: 'purging' }
  | { status: 'purged' }
  | { status: 'purgeFailed'; errorName: string };

// The class name only: a message may carry a path or an id (ARCHITECTURE §9).
const nameOf = (error: unknown) => (error instanceof Error ? error.name : 'Error');

/** Development only: opens the development diver's database, reports its encryption, purges. */
export function useDevDatabase(): { state: DevDatabaseState; purge: () => void } {
  const [state, setState] = useState<DevDatabaseState>({ status: 'opening' });

  useEffect(() => {
    let active = true;
    (async () => {
      const database = await openDiverDatabase(DEV_DIVER_ID);
      const cipherVersion = (await readCipherVersion(database)) ?? '';
      const storeWorks = await checkLocalStore(database);
      return { cipherVersion, storeWorks, ...databaseBackupStatus() };
    })().then(
      (details) => {
        if (active) setState({ status: 'open', ...details });
      },
      (error: unknown) => {
        if (active) setState({ status: 'failed', errorName: nameOf(error) });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const purge = useCallback(() => {
    setState({ status: 'purging' });
    purgeLocalData().then(
      () => setState({ status: 'purged' }),
      (error: unknown) => setState({ status: 'purgeFailed', errorName: nameOf(error) }),
    );
  }, []);

  return { state, purge };
}
