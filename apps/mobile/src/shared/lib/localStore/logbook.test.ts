import { MISSING_MEMBER_MESSAGE } from '@e-deep/client/dive-form';
import {
  deleteDiveLocally,
  type ConflictReason,
  type LocalStore,
  type OutboxBlockReason,
  type OutboxServerCopy,
} from '@e-deep/client/sync';
import {
  diveChange,
  diveDeleteChange,
  siteChange,
  syncBuddy,
  syncDiveBuddy,
  syncEvent,
  syncLevel,
  syncParticipation,
  syncSite,
  T1,
} from '@e-deep/client/testing';
import type { SyncChange } from '@e-deep/shared';

import { migrateDatabase } from '../db/migrations';
import { createLogbook } from './logbook';
import { MalformedLocalRowError } from './rows';
import { createSqliteLocalStore } from './sqliteLocalStore';
import { openNodeConnection } from './testing/nodeConnection';
import { countUnsynced } from './unsynced';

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

  it('tells what the server does not have of each dive, and counts it', async () => {
    const reasons: Record<string, OutboxBlockReason | null> = {
      waiting: null,
      invalid: { kind: 'invalid', fieldErrors: { 'participation.maxDepthM': ['max'] } },
      unnamed: { kind: 'invalid', fieldErrors: { 'event.id': ['uuid-v7'] } },
      reference: { kind: 'failed', code: 'invalid-reference' },
      failed: { kind: 'failed', code: 'identifier-conflict' },
      large: { kind: 'too-large' },
    };
    await addDive('SENT', '2026-04-01T10:00:00Z');
    for (const [id, reason] of Object.entries(reasons)) {
      await addDive(id.toUpperCase(), '2026-04-01T10:00:00Z');
      await store.transaction(async (tx) => {
        const change = diveChange(id, 'site', null);
        const entry = { id, change, serverCopy: null, sent: false, deleteAfterCreation: false };
        const seq = await tx.putOutbox(entry);
        if (reason !== null) await tx.markOutboxBlocked(id, seq, reason);
      });
    }
    // No dive of the log: counted all the same.
    await store.transaction((tx) =>
      tx.putOutbox({
        id: 'other',
        change: siteChange('other', null),
        serverCopy: null,
        sent: false,
        deleteAfterCreation: false,
      }),
    );
    const logbook = createLogbook(connection);

    const states = (await logbook.read()).map(({ event, unsent }) => [event.id, unsent]);
    expect(Object.fromEntries(states)).toEqual({
      SENT: null,
      WAITING: 'waiting',
      INVALID: 'to-fix',
      UNNAMED: 'refused',
      REFERENCE: 'to-fix',
      FAILED: 'refused',
      LARGE: 'refused',
    });
    await expect(logbook.countChanges()).resolves.toEqual({ waiting: 2, blocked: 5 });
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

    expect(dive?.site?.id).toBe('site');
    expect(dive?.buddies.map(({ id }) => id)).toEqual(['buddy-1', 'buddy-2']);
    expect(dive?.missingBuddyIds).toEqual(['unknown']);
  });

  it('says what to fix, and whether the server has a version to come back to', async () => {
    await store.transaction(async (tx) => {
      await tx.upsert('buddies', syncBuddy('b1'));
      await tx.upsert('buddies', syncBuddy('b2'));
    });
    const refused = async (id: string, buddyIds: string[], serverCopy: OutboxServerCopy) => {
      await addDive(id, '2026-04-09T12:00:00+02:00', buddyIds);
      await store.transaction(async (tx) => {
        const change = diveChange(id, 'site', null, {
          buddies: buddyIds.map((buddyId) => ({
            id: buddyId,
            firstName: 'Lucas',
            lastName: 'Martin',
            levelCode: null,
            isNew: false,
          })),
        });
        const seq = await tx.putOutbox({
          id,
          change,
          serverCopy,
          sent: true,
          deleteAfterCreation: false,
        });
        await tx.markOutboxBlocked(id, seq, { kind: 'failed', code: 'invalid-reference' });
      });
    };
    await refused('gone', ['b1', 'B2'], { kind: 'unknown' });
    // Takes them out of the participation too.
    await store.transaction((tx) => tx.delete('buddies', 'b2'));
    await refused('new', ['b1'], null);
    await addDive('sent', '2026-04-09T12:00:00+02:00');

    const read = await createLogbook(connection).read();
    const byId = new Map(read.map((dive) => [dive.event.id, dive]));

    expect(byId.get('gone')).toMatchObject({
      missingBuddyIds: ['B2'],
      toFix: { team: MISSING_MEMBER_MESSAGE },
      isServed: true,
    });
    expect(Object.keys(byId.get('new')?.toFix ?? {})).toEqual(['site', 'team']);
    expect(byId.get('new')?.isServed).toBe(false);
    expect(byId.get('sent')).toMatchObject({ toFix: null, isServed: true });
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

  it('keeps the log readable when the site of a dive is still to be received', async () => {
    await addDive('dive', '2026-04-09T12:00:00+02:00', [], 'missing');

    await expect(createLogbook(connection).read()).resolves.toMatchObject([
      { event: { id: 'dive' }, site: null },
    ]);
  });

  it('tells a dive changed elsewhere, until a later write waits to be sent', async () => {
    await addDive('dive', '2026-04-09T12:00:00+02:00');
    const change = diveDeleteChange('dive', T1);
    await store.transaction((tx) =>
      tx.putConflictDraft({
        id: 'dive',
        change,
        reason: 'conflict',
        writtenAt: null,
        current: null,
      }),
    );
    const logbook = createLogbook(connection);

    await expect(logbook.read()).resolves.toMatchObject([{ unsent: 'changed-elsewhere' }]);
    await expect(logbook.countChanges()).resolves.toEqual({ waiting: 0, blocked: 1 });

    await store.transaction((tx) =>
      tx.putOutbox({
        id: 'dive',
        change,
        serverCopy: null,
        sent: false,
        deleteAfterCreation: false,
      }),
    );
    await expect(logbook.read()).resolves.toMatchObject([{ unsent: 'waiting' }]);
    await expect(logbook.countChanges()).resolves.toEqual({ waiting: 1, blocked: 0 });
  });

  it('tells the changes whose dive has left the log', async () => {
    const startedAt = '2026-04-09T12:00:00+02:00';
    const named = { startedAt, siteName: 'Site site' };
    await addDive('LISTED', startedAt);
    await addDive('DELETED', startedAt);
    await addDive('REFUSED', startedAt);
    const refusedId = 'refused';
    await store.transaction(async (tx) => {
      await tx.putOutbox({
        id: 'listed',
        change: diveChange('LISTED', 'site', T1),
        serverCopy: null,
        sent: false,
        deleteAfterCreation: false,
      });
      await tx.putConflictDraft({
        id: 'elsewhere',
        change: diveChange('elsewhere', 'site', T1),
        reason: 'stale-restore',
        writtenAt: null,
        current: null,
      });
      // Its creation may have reached the server: it is sent again, then deleted.
      await tx.putOutbox({
        id: 'created',
        change: diveChange('created', 'site', null),
        serverCopy: null,
        sent: true,
        deleteAfterCreation: true,
      });
      await tx.putOutbox({
        id: 'unknown',
        change: diveDeleteChange('unknown', T1),
        serverCopy: { kind: 'unknown' },
        sent: false,
        deleteAfterCreation: false,
      });
    });
    await deleteDiveLocally(store, 'DELETED');
    await deleteDiveLocally(store, 'REFUSED');
    await store.transaction(async (tx) => {
      const entry = await tx.readOutbox(refusedId);
      await tx.markOutboxBlocked(refusedId, entry?.seq ?? 0, { kind: 'failed', code: 'not-found' });
    });
    const logbook = createLogbook(connection);
    const changes = await logbook.readUnlistedChanges();

    expect(changes).toEqual([
      {
        id: 'created',
        state: 'waiting',
        isDeletion: true,
        ...named,
        startedAt: syncEvent('any', 'site').startedAt,
      },
      { id: 'unknown', state: 'waiting', isDeletion: true, startedAt: null, siteName: null },
      { id: 'deleted', state: 'waiting', isDeletion: true, ...named },
      { id: 'refused', state: 'refused', isDeletion: true, ...named },
    ]);
    await expect(logbook.readLostChanges()).resolves.toMatchObject([{ id: 'elsewhere' }]);
    // With the dives of the log, exactly what the state line counts: a lost change is not blocked.
    const { waiting, blocked } = await logbook.countChanges();
    const listed = (await logbook.read()).filter(({ unsent }) => unsent !== null);
    expect(waiting + blocked).toBe(changes.length + listed.length);
  });

  it('tells the changes lost with their dives, until read, a later write or their return', async () => {
    const draft = (id: string, reason: ConflictReason, change: SyncChange) => ({
      id,
      change,
      reason,
      current: null,
      writtenAt: 1000,
    });
    const { startedAt } = syncEvent('any', 'site');
    const event = syncEvent('deletion', 'site');
    await store.transaction(async (tx) => {
      await tx.upsert('sites', syncSite('site'));
      await tx.putConflictDraft(draft('PURGED', 'purged', diveChange('purged', 'site', T1)));
      await tx.putConflictDraft(draft('edit', 'stale-restore', diveChange('edit', 'site-2', T1)));
      await tx.putConflictDraft({
        ...draft('deletion', 'conflict', diveDeleteChange('deletion', T1)),
        current: { kind: 'dive', event, participation: syncParticipation('p', 'deletion') },
      });
      await tx.putConflictDraft(draft('again', 'conflict', diveChange('again', 'site', T1)));
      await tx.putOutbox({
        id: 'again',
        change: diveChange('again', 'site', T1),
        serverCopy: null,
        sent: false,
        deleteAfterCreation: false,
      });
      await tx.putConflictDraft(draft('listed', 'conflict', diveChange('listed', 'site', T1)));
    });
    await addDive('LISTED', startedAt);
    const lost = { startedAt, writtenAt: 1000, reason: 'deleted-elsewhere', isDeletion: false };

    await expect(createLogbook(connection).readLostChanges()).resolves.toEqual([
      { ...lost, id: 'deletion', isDeletion: true, siteName: 'Site site' },
      // The site is gone too: named as it was sent.
      { ...lost, id: 'edit', siteName: 'Site site-2' },
      { ...lost, id: 'purged', reason: 'purged', siteName: 'Site site' },
    ]);
    // The one of the log, and the write to send.
    await expect(createLogbook(connection).countChanges()).resolves.toEqual({
      waiting: 1,
      blocked: 1,
    });
  });

  it('tells the sites merged on the web, once the site that stays is there', async () => {
    await store.transaction(async (tx) => {
      await tx.upsert('sites', syncSite('INTO'));
      await tx.putSiteMerge({ id: 'first', name: 'Revellata', intoId: 'into' });
      await tx.putSiteMerge({ id: 'second', name: 'La Biblio', intoId: 'site' });
      await tx.putSiteMerge({ id: 'third', name: 'Le Danger', intoId: 'not-yet' });
    });
    await addDive('dive', '2026-04-09T10:12:00+02:00', [], 'into');

    const logbook = createLogbook(connection);
    await expect(logbook.readMergedSites()).resolves.toEqual([
      {
        id: 'first',
        name: 'Revellata',
        into: { id: 'INTO', name: syncSite('INTO').name },
        hasDives: true,
      },
      {
        id: 'second',
        name: 'La Biblio',
        into: { id: 'site', name: syncSite('site').name },
        hasDives: false,
      },
    ]);
    // Nothing of the diver is waiting there.
    await expect(logbook.countChanges()).resolves.toEqual({ waiting: 0, blocked: 0 });
    await expect(countUnsynced(connection)).resolves.toBe(0);
  });

  it('refuses a stored draft it could not name', async () => {
    await connection.execAsync(
      `INSERT INTO conflict_drafts (id_key, draft) VALUES ('odd',
        '{"id":"odd","change":{"kind":"dive","record":{}},"reason":"purged","current":null}')`,
    );
    await expect(createLogbook(connection).readLostChanges()).rejects.toThrow(
      MalformedLocalRowError,
    );
  });

  describe('the version of this device of a dive changed elsewhere', () => {
    const putDraft = (change: SyncChange, writtenAt: number | null = 1000) =>
      store.transaction((tx) =>
        tx.putConflictDraft({
          id: 'dive',
          change,
          reason: 'conflict',
          current: null,
          writtenAt,
        }),
      );
    const readConflict = () => createLogbook(connection).readConflict('DIVE');

    it('is read like a dive, its contacts by their own rows or by their names', async () => {
      const [n2, n3] = [syncLevel('l2', { code: 'N2' }), syncLevel('l3', { code: 'N3' })];
      await addDive('dive', '2026-04-09T12:00:00+02:00');
      await store.transaction(async (tx) => {
        await tx.replaceLevels([n2, n3]);
        await tx.upsert('buddies', syncBuddy('b2', { certificationLevelId: 'l2' }));
      });
      const gone = { ...syncDiveBuddy('b1'), firstName: 'Inès', levelCode: 'N3' };
      const site = { id: 'site-gone', name: 'Les Moines', isNew: false };
      await putDraft(
        diveChange('dive', 'site-gone', T1, {
          site,
          buddies: [{ ...syncDiveBuddy('b2'), levelCode: 'N2' }, gone],
          observations: [{ label: 'Mérou', count: 2 }],
        }),
      );

      await expect(readConflict()).resolves.toMatchObject({
        writtenAt: 1000,
        // Not the one the server has never served: it is new, with its level.
        givenLevels: [{ levelCode: 'N2' }],
        mine: {
          event: { id: 'dive', siteId: 'site-gone' },
          participation: { id: 'p-dive', maxDepthM: 18.5, observations: [{ label: 'Mérou' }] },
          site: { name: 'Les Moines' },
          buddies: [
            { id: 'b1', firstName: 'Inès', level: n3 },
            { id: 'b2', level: n2 },
          ],
        },
      });
    });

    it('is `null` when the diver deleted the dive', async () => {
      await addDive('dive', '2026-04-09T12:00:00+02:00');
      await putDraft(diveDeleteChange('dive', T1));
      await expect(readConflict()).resolves.toEqual({
        mine: null,
        writtenAt: 1000,
        givenLevels: [],
      });
    });

    it('has no date in a draft stored before it was kept', async () => {
      await addDive('dive', '2026-04-09T12:00:00+02:00');
      const draft = { id: 'dive', reason: 'conflict', current: null };
      await connection.runAsync('INSERT INTO conflict_drafts (id_key, draft) VALUES (?, ?)', [
        'dive',
        JSON.stringify({ ...draft, change: diveDeleteChange('dive', T1) }),
      ]);
      await expect(readConflict()).resolves.toEqual({
        mine: null,
        writtenAt: null,
        givenLevels: [],
      });
    });

    it('is nothing to choose once settled, or while a later write waits', async () => {
      await addDive('dive', '2026-04-09T12:00:00+02:00');
      await expect(readConflict()).resolves.toBeNull();
      const change = diveChange('dive', 'site', T1);
      await putDraft(change);
      await store.transaction((tx) =>
        tx.putOutbox({
          id: 'dive',
          change,
          serverCopy: null,
          sent: false,
          deleteAfterCreation: false,
        }),
      );
      await expect(readConflict()).resolves.toBeNull();
    });
  });

  it('reads every site, dived or not, and the levels', async () => {
    const level = syncLevel('l1', { code: 'N2' });
    await store.transaction(async (tx) => {
      await tx.upsert('sites', syncSite('never-dived'));
      await tx.replaceLevels([level]);
    });
    await addDive('e1', '2026-04-09T12:00:00+02:00');

    const logbook = createLogbook(connection);
    expect((await logbook.readSites()).map(({ id }) => id).sort()).toEqual(['never-dived', 'site']);
    await expect(logbook.readLevels()).resolves.toEqual([level]);
  });
});
