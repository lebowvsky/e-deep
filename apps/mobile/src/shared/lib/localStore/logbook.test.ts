import type { LocalStore } from '@e-deep/client/sync';
import {
  syncBuddy,
  syncEvent,
  syncLevel,
  syncParticipation,
  syncSite,
} from '@e-deep/client/testing';

import { migrateDatabase } from '../db/migrations';
import { createLogbook } from './logbook';
import { MalformedLocalRowError } from './rows';
import { createSqliteLocalStore } from './sqliteLocalStore';
import { openNodeConnection } from './testing/nodeConnection';

let connection: ReturnType<typeof openNodeConnection>;
let store: LocalStore;

beforeEach(async () => {
  connection = openNodeConnection();
  await migrateDatabase(connection);
  store = createSqliteLocalStore(connection);
  await store.transaction((tx) => tx.upsert('sites', syncSite('site')));
});
afterEach(() => {
  connection.close();
});

const addDive = (id: string, startedAt: string, buddyIds: string[] = [], siteId = 'site') =>
  store.transaction(async (tx) => {
    await tx.upsert('events', syncEvent(id, siteId, { startedAt }));
    await tx.upsert('participations', syncParticipation(`p-${id}`, id, { buddyIds }));
  });

const numbers = async () =>
  (await createLogbook(connection).read()).map(({ number, event }) => [number, event.id]);

describe('createLogbook', () => {
  it('is empty without a dive', async () => {
    await expect(createLogbook(connection).read()).resolves.toEqual([]);
  });

  it('numbers the dives by instant, whatever their offset, the latest first', async () => {
    await addDive('noon-paris', '2026-04-09T12:00:00+02:00');
    // Later on the clock of the place, earlier in time.
    await addDive('evening-tahiti', '2026-04-08T23:00:00-10:00');
    await addDive('oldest', '2025-01-01T10:00:00+01:00');

    await expect(numbers()).resolves.toEqual([
      [3, 'noon-paris'],
      [2, 'evening-tahiti'],
      [1, 'oldest'],
    ]);
  });

  it('separates two dives of the same instant by id, whatever its case, like PostgreSQL', async () => {
    await addDive('0193A1B2-B', '2026-04-09T12:00:00+02:00');
    await addDive('0193a1b2-a', '2026-04-09T10:00:00Z');

    await expect(numbers()).resolves.toEqual([
      [2, '0193A1B2-B'],
      [1, '0193a1b2-a'],
    ]);
  });

  it('counts only the dives that have a participation', async () => {
    await store.transaction((tx) => tx.upsert('events', syncEvent('alone', 'site')));
    await addDive('dive', '2026-04-10T12:00:00+02:00');

    await expect(numbers()).resolves.toEqual([[1, 'dive']]);
  });

  it('joins the site and the buddies, by id, without one the device does not hold', async () => {
    await store.transaction(async (tx) => {
      await tx.upsert('buddies', syncBuddy('buddy-2'));
      await tx.upsert('buddies', syncBuddy('buddy-1'));
    });
    await addDive('dive', '2026-04-09T12:00:00+02:00', ['BUDDY-2', 'unknown', 'buddy-1']);

    const [dive] = await createLogbook(connection).read();

    expect(dive?.site.id).toBe('site');
    expect(dive?.buddies.map(({ id }) => id)).toEqual(['buddy-1', 'buddy-2']);
  });

  it('gives their level to the diver and the buddies, `null` for one the device does not hold', async () => {
    await store.transaction(async (tx) => {
      await tx.replaceLevels([syncLevel('n2'), syncLevel('n3')]);
      await tx.upsert('buddies', syncBuddy('buddy-1', { certificationLevelId: 'N3' }));
      await tx.upsert('buddies', syncBuddy('buddy-2', { certificationLevelId: 'gone' }));
      await tx.upsert('buddies', syncBuddy('buddy-3', { certificationLevelId: null }));
      await tx.upsert('events', syncEvent('dive', 'site'));
      await tx.upsert(
        'participations',
        syncParticipation('p', 'dive', {
          certificationLevelId: 'n2',
          buddyIds: ['buddy-1', 'buddy-2', 'buddy-3'],
        }),
      );
    });

    const [dive] = await createLogbook(connection).read();

    expect(dive?.diverLevel?.id).toBe('n2');
    expect(dive?.buddies.map(({ level }) => level?.id ?? null)).toEqual(['n3', null, null]);
  });

  it('refuses a dive without its site rather than leaving it out silently', async () => {
    await addDive('dive', '2026-04-09T12:00:00+02:00', [], 'missing');

    await expect(createLogbook(connection).read()).rejects.toThrow(MalformedLocalRowError);
  });
});
