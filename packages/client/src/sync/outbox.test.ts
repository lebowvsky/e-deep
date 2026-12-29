import { describe, expect, it } from 'vitest';
import { applyPage } from './applyPage';
import { INITIAL_SYNC_STATE } from './cursor';
import type { OutboxEntry } from './localStore';
import {
  MAX_CHANGES_PER_PUSH,
  MAX_PUSH_BODY_BYTES,
  abandonLocalWrite,
  nextBatch,
  recordDiveDelete,
  recordDiveWrite,
  recordSiteWrite,
  sentKeyOf,
  utf8Length,
} from './outbox';
import { NEVER_SERVED } from './syncInstants';
import { createMemoryLocalStore } from '../testing/sync/memoryLocalStore';
import {
  T1,
  T2,
  T3,
  diveChange,
  diveDeleteChange,
  outboxEntry,
  siteChange,
  siteTombstone,
  syncDiveWrite,
  syncEvent,
  syncPage,
  syncParticipation,
  syncSite,
  syncSiteWrite,
  tombstone,
} from '../testing/sync/syncFixtures';

const OPTIONS = { protocolVersion: 1, lastPulledAt: T1 } as const;

const entry = (seq: number, change: OutboxEntry['change'], id: string): OutboxEntry => ({
  ...outboxEntry(seq, change),
  id,
});

describe('recording local writes', () => {
  it('keeps the base of the first unpushed write when a later one replaces it', async () => {
    const store = createMemoryLocalStore();
    const { baseUpdatedAt: _base, ...site } = syncSiteWrite('s1', T1, { name: 'First' });
    await store.transaction((tx) => recordSiteWrite(tx, site, T1));
    await store.transaction((tx) => recordSiteWrite(tx, { ...site, name: 'Second' }, T2));

    const [only, ...rest] = store.snapshot().outbox;
    expect(rest).toEqual([]);
    expect(only?.change).toEqual(siteChange('s1', T1, { name: 'Second' }));
    expect(only?.seq).toBe(2);
  });

  it('unblocks an entry the diver edits again', async () => {
    const store = createMemoryLocalStore({
      outbox: [{ ...entry(1, diveChange('e1', 's1', T1), 'e1'), blocked: { kind: 'too-large' } }],
    });
    const { baseUpdatedAt: _base, ...dive } = syncDiveWrite('e1', 's1', null);
    await store.transaction((tx) => recordDiveWrite(tx, dive, null));

    const [only] = store.snapshot().outbox;
    expect(only).toEqual(outboxEntry(2, diveChange('e1', 's1', T1)));
  });

  it('turns the deletion of a pushed dive into a dive-delete on its base', async () => {
    const store = createMemoryLocalStore({ outbox: [entry(4, diveChange('e1', 's1', T1), 'e1')] });

    const seq = await store.transaction((tx) => recordDiveDelete(tx, 'e1', T2));

    expect(seq).toBe(5);
    expect(store.snapshot().outbox).toEqual([
      entry(5, { kind: 'dive-delete', id: 'e1', baseUpdatedAt: T1 }, 'e1'),
    ]);
  });

  it('drops the entry of a creation never pushed instead of deleting it', async () => {
    const store = createMemoryLocalStore({
      outbox: [entry(1, diveChange('e1', 's1', null), 'e1')],
    });

    const seq = await store.transaction((tx) => recordDiveDelete(tx, 'e1', null));

    expect(seq).toBeNull();
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('abandons an entry', async () => {
    const store = createMemoryLocalStore({ outbox: [entry(1, siteChange('s1', T1), 's1')] });

    expect(await store.transaction((tx) => abandonLocalWrite(tx, 's1'))).toBe(true);
    expect(await store.transaction((tx) => abandonLocalWrite(tx, 's1'))).toBe(false);
    expect(store.snapshot().outbox).toEqual([]);
  });
});

describe('utf8Length', () => {
  it('counts the bytes of each code point', () => {
    expect(utf8Length('abc')).toBe(3);
    expect(utf8Length('é')).toBe(2);
    expect(utf8Length('€')).toBe(3);
    expect(utf8Length('🐠')).toBe(4);
    expect(utf8Length(JSON.stringify({ label: 'Mérou 🐟' }))).toBe(23);
  });
});

describe('nextBatch', () => {
  it('sends the sites first, then the rest in the order of the writes', () => {
    const batch = nextBatch(
      [
        entry(1, diveChange('e1', 's1', T1), 'e1'),
        entry(2, siteChange('s2', null), 's2'),
        entry(3, { kind: 'dive-delete', id: 'e2', baseUpdatedAt: T1 }, 'e2'),
        entry(4, siteChange('s1', T1), 's1'),
      ],
      OPTIONS,
    );

    expect(batch?.entries.map(({ id }) => id)).toEqual(['s2', 's1', 'e1', 'e2']);
    expect(batch?.request).toEqual({
      protocolVersion: 1,
      lastPulledAt: T1,
      changes: batch?.entries.map(({ change }) => change),
    });
  });

  it('leaves out blocked entries and versions already sent', () => {
    const batch = nextBatch(
      [
        { ...entry(1, siteChange('s1', T1), 's1'), blocked: { kind: 'failed', code: 'not-found' } },
        entry(2, siteChange('s2', T1), 's2'),
        entry(3, siteChange('s3', T1), 's3'),
      ],
      { ...OPTIONS, sent: new Set([sentKeyOf({ id: 's2', seq: 2 })]) },
    );

    expect(batch?.entries.map(({ id }) => id)).toEqual(['s3']);
    expect(
      nextBatch([entry(1, siteChange('s1', T1), 's1')], {
        ...OPTIONS,
        sent: new Set(['s1:1']),
      }),
    ).toBeNull();
  });

  it('sends at most 25 changes', () => {
    const entries = Array.from({ length: 30 }, (_, index) =>
      entry(index + 1, siteChange(`s${index}`, T1), `s${index}`),
    );

    expect(nextBatch(entries, OPTIONS)?.entries).toHaveLength(MAX_CHANGES_PER_PUSH);
  });

  it('keeps the body under the size limit, and sets apart a change too large alone', () => {
    const notes = 'x'.repeat(40_000);
    const big = (id: string) =>
      diveChange(id, 's1', T1, {
        participation: { ...syncDiveWrite(id, 's1', T1).participation, notes },
      });
    const huge = diveChange('e9', 's1', T1, {
      participation: { ...syncDiveWrite('e9', 's1', T1).participation, notes: 'é'.repeat(50_000) },
    });

    const batch = nextBatch(
      [
        entry(1, huge, 'e9'),
        entry(2, big('e1'), 'e1'),
        entry(3, big('e2'), 'e2'),
        entry(4, big('e3'), 'e3'),
      ],
      OPTIONS,
    );

    expect(batch?.tooLarge.map(({ id }) => id)).toEqual(['e9']);
    expect(batch?.entries.map(({ id }) => id)).toEqual(['e1', 'e2']);
    expect(utf8Length(JSON.stringify(batch?.request))).toBeLessThanOrEqual(MAX_PUSH_BODY_BYTES);
  });
});

/** The write of a site as `recordSiteWrite` takes it: no `baseUpdatedAt`. */
function siteWrite(id: string, name: string) {
  const { baseUpdatedAt: _base, ...site } = syncSiteWrite(id, null, { name });
  return site;
}

/** The write of a dive as `recordDiveWrite` takes it: no `baseUpdatedAt`. */
function diveWrite(eventId: string, siteId: string, notes: string | null = null) {
  const { baseUpdatedAt: _base, ...dive } = syncDiveWrite(eventId, siteId, null);
  return { ...dive, participation: { ...dive.participation, notes } };
}

/** A dive change whose notes are `notes`, to give it a size. */
const diveWithNotes = (id: string, notes: string) =>
  diveChange(id, 's1', T1, {
    participation: { ...syncDiveWrite(id, 's1', T1).participation, notes },
  });

describe('recording local writes, in depth', () => {
  it('keeps the base of the first unpushed dive write through several replacements', async () => {
    const store = createMemoryLocalStore();
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite('e1', 's1', 'one'), T1));
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite('e1', 's1', 'two'), T2));
    const seq = await store.transaction((tx) =>
      recordDiveWrite(tx, diveWrite('e1', 's1', 'three'), T3),
    );

    expect(seq).toBe(3);
    const [only, ...rest] = store.snapshot().outbox;
    expect(rest).toEqual([]);
    expect(only?.change).toEqual(
      diveChange('e1', 's1', T1, {
        participation: { ...syncDiveWrite('e1', 's1', T1).participation, notes: 'three' },
      }),
    );
  });

  it('keeps a creation a creation when it is edited again before any push', async () => {
    const store = createMemoryLocalStore();
    await store.transaction((tx) => recordSiteWrite(tx, siteWrite('s1', 'First'), null));
    await store.transaction((tx) => recordSiteWrite(tx, siteWrite('s1', 'Second'), T2));

    expect(store.snapshot().outbox).toEqual([
      outboxEntry(2, siteChange('s1', null, { name: 'Second' })),
    ]);
  });

  it('draws seqs that keep growing across removals and new entries', async () => {
    const store = createMemoryLocalStore();
    const first = await store.transaction((tx) => recordSiteWrite(tx, siteWrite('s1', 'A'), null));
    await store.transaction((tx) => abandonLocalWrite(tx, 's1'));
    const second = await store.transaction((tx) => recordSiteWrite(tx, siteWrite('s1', 'B'), null));
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite('e1', 's1'), null));
    expect(await store.transaction((tx) => recordDiveDelete(tx, 'e1', null))).toBeNull();
    const third = await store.transaction((tx) => recordDiveWrite(tx, diveWrite('e1', 's1'), null));

    expect(first).toBe(1);
    expect(second).toBe(2);
    expect(third).toBe(4);
    expect(store.snapshot().outbox.map(({ id, seq }) => [id, seq])).toEqual([
      ['s1', 2],
      ['e1', 4],
    ]);
  });

  it('drops an unpushed creation on its deletion, whatever base the caller gives', async () => {
    const store = createMemoryLocalStore({
      outbox: [outboxEntry(3, diveChange('e1', 's1', null))],
    });

    expect(await store.transaction((tx) => recordDiveDelete(tx, 'e1', T2))).toBeNull();
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('records nothing for the deletion of a dive neither pushed nor queued', async () => {
    const store = createMemoryLocalStore();

    expect(await store.transaction((tx) => recordDiveDelete(tx, 'e1', null))).toBeNull();
    expect(store.snapshot().outbox).toEqual([]);
  });

  it('deletes a pulled dive with no entry on the base the caller gives', async () => {
    const store = createMemoryLocalStore();

    const seq = await store.transaction((tx) => recordDiveDelete(tx, 'e1', T2));

    expect(seq).toBe(1);
    expect(store.snapshot().outbox).toEqual([outboxEntry(1, diveDeleteChange('e1', T2))]);
  });

  it('abandons a blocked entry, and tells when there was none', async () => {
    const store = createMemoryLocalStore({
      outbox: [
        outboxEntry(1, siteChange('s1', T1), { kind: 'failed', code: 'identifier-conflict' }),
        outboxEntry(2, siteChange('s2', T1)),
      ],
    });

    expect(await store.transaction((tx) => abandonLocalWrite(tx, 's1'))).toBe(true);
    expect(await store.transaction((tx) => abandonLocalWrite(tx, 's9'))).toBe(false);
    expect(store.snapshot().outbox.map(({ id }) => id)).toEqual(['s2']);
  });
});

describe('outbox ids without case', () => {
  const UPPER = '0193A1B2-C3D4-7E5F-8A9B-0C1D2E3F4A5B';
  const LOWER = UPPER.toLowerCase();

  it('keys an entry by its id in lower case', async () => {
    const store = createMemoryLocalStore();
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite(UPPER, 's1'), T1));
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite(LOWER, 's1', 'again'), T2));

    const [only, ...rest] = store.snapshot().outbox;
    expect(rest).toEqual([]);
    expect(only?.id).toBe(LOWER);
    expect(only?.change.kind === 'dive' && only.change.record.baseUpdatedAt).toBe(T1);
  });

  it('deletes and abandons an entry named in another case', async () => {
    const store = createMemoryLocalStore();
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite(LOWER, 's1'), T1));

    await store.transaction((tx) => recordDiveDelete(tx, UPPER, T3));
    expect(store.snapshot().outbox).toEqual([outboxEntry(2, diveDeleteChange(LOWER, T1))]);

    expect(await store.transaction((tx) => abandonLocalWrite(tx, UPPER))).toBe(true);
    expect(store.snapshot().outbox).toEqual([]);
  });
});

describe('nextBatch, in depth', () => {
  it('sends the 26th change with the next batch', () => {
    const entries = Array.from({ length: 26 }, (_, index) =>
      outboxEntry(index + 1, siteChange(`s${index}`, T1)),
    );
    const first = nextBatch(entries, OPTIONS);
    const sent = new Set(first?.entries.map(sentKeyOf));

    expect(nextBatch(entries, { ...OPTIONS, sent })?.entries.map(({ id }) => id)).toEqual(['s25']);
  });

  it('counts 25 changes after the sites have been put first', () => {
    const dives = Array.from({ length: 24 }, (_, index) =>
      outboxEntry(index + 1, diveChange(`e${index}`, 's1', T1)),
    );
    const sites = [
      outboxEntry(30, siteChange('s1', null)),
      outboxEntry(31, siteChange('s2', null)),
    ];

    const batch = nextBatch([...dives, ...sites], OPTIONS);

    expect(batch?.entries).toHaveLength(MAX_CHANGES_PER_PUSH);
    expect(batch?.entries.slice(0, 2).map(({ id }) => id)).toEqual(['s1', 's2']);
    expect(batch?.entries.at(-1)?.id).toBe('e22');
  });

  it('counts the body in UTF-8 bytes, not in characters', () => {
    // 30,000 characters but 60,000 bytes each: two would be under the limit in characters only.
    const first = outboxEntry(1, diveWithNotes('e1', 'é'.repeat(30_000)));
    const second = outboxEntry(2, diveWithNotes('e2', 'é'.repeat(30_000)));

    const batch = nextBatch([first, second], OPTIONS);

    expect(batch?.entries.map(({ id }) => id)).toEqual(['e1']);
    expect(batch?.tooLarge).toEqual([]);
  });

  it('sets apart a change over the limit in bytes though not in characters', () => {
    // 46,000 UTF-16 units, 92,000 bytes.
    const huge = outboxEntry(1, diveWithNotes('e1', '🐠'.repeat(23_000)));

    expect(JSON.stringify(huge.change).length).toBeLessThan(MAX_PUSH_BODY_BYTES);
    expect(nextBatch([huge], OPTIONS)).toEqual({
      entries: [],
      request: { ...OPTIONS, changes: [] },
      tooLarge: [huge],
    });
  });

  it('fills the body up to the limit exactly, separating comma included', () => {
    const envelope = utf8Length(JSON.stringify({ ...OPTIONS, changes: [] }));
    const sized = (id: string, seq: number, bytes: number) => {
      const bare = diveWithNotes(id, '');
      const notes = 'x'.repeat(bytes - utf8Length(JSON.stringify(bare)));
      return outboxEntry(seq, diveWithNotes(id, notes));
    };
    const half = Math.floor((MAX_PUSH_BODY_BYTES - envelope - 1) / 2);
    const first = sized('e1', 1, half);
    const exact = sized('e2', 2, MAX_PUSH_BODY_BYTES - envelope - 1 - half);
    const overByOne = sized('e2', 2, MAX_PUSH_BODY_BYTES - envelope - half);

    const full = nextBatch([first, exact], OPTIONS);
    expect(full?.entries.map(({ id }) => id)).toEqual(['e1', 'e2']);
    expect(utf8Length(JSON.stringify(full?.request))).toBe(MAX_PUSH_BODY_BYTES);

    expect(nextBatch([first, overByOne], OPTIONS)?.entries.map(({ id }) => id)).toEqual(['e1']);
  });

  it('leaves out blocked entries of every reason, and sends nothing when only they are left', () => {
    const entries = [
      outboxEntry(1, siteChange('s1', T1), { kind: 'too-large' }),
      outboxEntry(2, siteChange('s2', T1), { kind: 'invalid', fieldErrors: { name: ['max'] } }),
      outboxEntry(3, diveChange('e1', 's1', T1), { kind: 'failed', code: 'invalid-reference' }),
    ];

    expect(nextBatch(entries, OPTIONS)).toBeNull();
    expect(nextBatch([], OPTIONS)).toBeNull();
  });

  it('keeps the order of the writes between dives and dive deletions', () => {
    const batch = nextBatch(
      [
        outboxEntry(5, diveDeleteChange('e3', T1)),
        outboxEntry(2, diveChange('e1', 's1', T1)),
        outboxEntry(9, siteChange('s1', T1)),
        outboxEntry(4, diveChange('e2', 's1', null)),
      ],
      OPTIONS,
    );

    expect(batch?.entries.map(({ id }) => id)).toEqual(['s1', 'e1', 'e2', 'e3']);
  });
});

describe('the server copy of an entry', () => {
  const site = syncSite('s1', { name: 'Pulled' });
  const event = syncEvent('e1', 's1');
  const participation = syncParticipation('p1', 'e1');
  const pulledRows = { sites: [site], events: [event], participations: [participation] };

  it('is taken from the local rows at the first write, before they change', async () => {
    const store = createMemoryLocalStore({ tables: pulledRows });

    await store.transaction(async (tx) => {
      await recordSiteWrite(tx, siteWrite('s1', 'Mine'), T1);
      await tx.upsert('sites', { ...site, name: 'Mine' });
      await recordDiveWrite(tx, diveWrite('e1', 's1', 'mine'), T1);
      await tx.upsert('participations', { ...participation, notes: 'mine' });
    });

    expect(store.snapshot().outbox.map(({ serverCopy }) => serverCopy)).toEqual([
      { kind: 'site', row: site },
      { kind: 'dive', event, participation },
    ]);
  });

  it('is null for a creation, unknown for a record without local rows', async () => {
    const store = createMemoryLocalStore({ tables: { events: [event] } });

    await store.transaction(async (tx) => {
      await recordSiteWrite(tx, siteWrite('s-new', 'New'), null);
      await recordSiteWrite(tx, siteWrite('s-absent', 'Absent'), T1);
      await recordDiveWrite(tx, diveWrite('e1', 's1'), T1);
    });

    expect(store.snapshot().outbox.map(({ serverCopy }) => serverCopy)).toEqual([
      null,
      { kind: 'unknown' },
      { kind: 'unknown' },
    ]);
  });

  it('is kept by the writes that replace the entry, a deletion included', async () => {
    const store = createMemoryLocalStore({ tables: pulledRows });
    await store.transaction(async (tx) => {
      await recordDiveWrite(tx, diveWrite('e1', 's1', 'one'), T1);
      await tx.upsert('participations', { ...participation, notes: 'one' });
    });
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite('e1', 's1', 'two'), T2));
    const beforeDelete = store.snapshot().outbox[0]?.serverCopy;
    await store.transaction(async (tx) => {
      await recordDiveDelete(tx, 'e1', T2);
      await tx.delete('events', 'e1');
    });

    const copy = { kind: 'dive' as const, event, participation };
    expect(beforeDelete).toEqual(copy);
    expect(store.snapshot().outbox).toEqual([
      outboxEntry(3, diveDeleteChange('e1', T1), null, { serverCopy: copy }),
    ]);
  });
});

describe('deleting a dive whose creation is on its way', () => {
  const creation = diveChange('e1', 's1', null);

  it('keeps the creation, marked for deletion, when it was sent', async () => {
    const store = createMemoryLocalStore({
      outbox: [outboxEntry(4, creation, null, { sent: true })],
    });

    const seq = await store.transaction((tx) => recordDiveDelete(tx, 'e1', null));

    expect(seq).toBe(5);
    expect(store.snapshot().outbox).toEqual([
      outboxEntry(5, creation, null, { sent: true, deleteAfterCreation: true }),
    ]);
  });

  it('keeps the entry as it is when the dive is deleted again', async () => {
    const pending = outboxEntry(5, creation, null, { sent: true, deleteAfterCreation: true });
    const store = createMemoryLocalStore({ outbox: [pending] });

    expect(await store.transaction((tx) => recordDiveDelete(tx, 'E1', null))).toBe(5);
    expect(store.snapshot().outbox).toEqual([pending]);
  });

  it('asks the server about a refused creation: an earlier version may be there', async () => {
    const store = createMemoryLocalStore({
      outbox: [
        outboxEntry(1, creation, { kind: 'failed', code: 'invalid-reference' }, { sent: true }),
      ],
    });

    expect(await store.transaction((tx) => recordDiveDelete(tx, 'e1', null))).toBe(2);
    expect(store.snapshot().outbox).toEqual([
      outboxEntry(2, diveDeleteChange('e1', NEVER_SERVED), null, {
        serverCopy: null,
        sent: true,
      }),
    ]);

    // Written again after all: a creation, not an edit of a version nobody has.
    await store.transaction((tx) => recordDiveWrite(tx, diveWrite('e1', 's1'), null));
    expect(store.snapshot().outbox[0]?.change).toEqual(creation);
  });

  it('turns back into a creation when the diver writes the dive again', async () => {
    const store = createMemoryLocalStore({
      outbox: [outboxEntry(5, creation, null, { sent: true, deleteAfterCreation: true })],
    });

    await store.transaction((tx) => recordDiveWrite(tx, diveWrite('e1', 's1', 'back'), null));

    expect(store.snapshot().outbox).toEqual([
      outboxEntry(
        6,
        diveChange('e1', 's1', null, {
          participation: diveWrite('e1', 's1', 'back').participation,
        }),
        null,
        {
          sent: true,
        },
      ),
    ]);
  });
});

describe('abandoning a local write', () => {
  it('removes the rows of a creation never served: no ghost dive, no ghost site', async () => {
    const store = createMemoryLocalStore();
    await store.transaction(async (tx) => {
      await recordSiteWrite(tx, siteWrite('s-new', 'New'), null);
      await tx.upsert('sites', syncSite('s-new'));
      await recordDiveWrite(tx, diveWrite('e-new', 's-new'), null);
      await tx.upsert('events', syncEvent('e-new', 's-new'));
      await tx.upsert('participations', syncParticipation('p-new', 'e-new'));
    });

    await store.transaction(async (tx) => {
      await abandonLocalWrite(tx, 'e-new');
      await abandonLocalWrite(tx, 's-new');
    });

    const { tables, outbox } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.sites.size + tables.events.size + tables.participations.size).toBe(0);
  });

  it('puts back the site the server had before the edit', async () => {
    const pulled = syncSite('s1', { name: 'Pulled' });
    const store = createMemoryLocalStore({ tables: { sites: [pulled] } });
    await store.transaction(async (tx) => {
      await recordSiteWrite(tx, siteWrite('s1', 'Mine'), T1);
      await tx.upsert('sites', { ...pulled, name: 'Mine' });
    });

    expect(await store.transaction((tx) => abandonLocalWrite(tx, 's1'))).toBe(true);

    expect(store.snapshot().tables.sites.get('s1')).toEqual(pulled);
  });

  it('puts back the version a pull brought while the entry held the dive', async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1')],
        events: [syncEvent('e1', 's1')],
        participations: [syncParticipation('p1', 'e1')],
      },
    });
    await store.transaction(async (tx) => {
      await recordDiveWrite(tx, diveWrite('e1', 's1', 'mine'), T1);
      await tx.upsert('participations', syncParticipation('p1', 'e1', { notes: 'mine' }));
    });
    const served = {
      event: syncEvent('e1', 's1', { updatedAt: T2, diveCenter: 'Theirs' }),
      participation: syncParticipation('p1', 'e1', { updatedAt: T2, maxDepthM: 40 }),
    };
    await applyPage(
      store,
      syncPage({ events: [served.event], participations: [served.participation] }),
    );
    expect(store.snapshot().tables.events.get('e1')).toEqual(syncEvent('e1', 's1'));

    await store.transaction((tx) => abandonLocalWrite(tx, 'e1'));

    const { tables, outbox, syncState } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.events.get('e1')).toEqual(served.event);
    expect([...tables.participations.values()]).toEqual([served.participation]);
    expect(syncState).toEqual({ cursor: 'cursor-end', lastPulledAt: T3 });
  });

  it('puts back a dive the diver deleted, its participation in place of the local one', async () => {
    const event = syncEvent('e1', 's1');
    const participation = syncParticipation('p-server', 'e1');
    const store = createMemoryLocalStore({
      tables: { events: [event], participations: [syncParticipation('p-local', 'e1')] },
      outbox: [
        outboxEntry(1, diveDeleteChange('e1', T1), null, {
          serverCopy: { kind: 'dive', event, participation },
        }),
      ],
    });

    await store.transaction((tx) => abandonLocalWrite(tx, 'e1'));

    const { tables } = store.snapshot();
    expect(tables.events.get('e1')).toEqual(event);
    expect([...tables.participations.values()]).toEqual([participation]);
  });

  it("removes the rows of a record the server deleted, a merged site's dives moved", async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite('s2')],
        events: [syncEvent('e1', 's1'), syncEvent('e2', 's1')],
        participations: [syncParticipation('p2', 'e2')],
      },
      outbox: [
        outboxEntry(1, siteChange('s1', T1), null, {
          serverCopy: { kind: 'site', row: siteTombstone('s1', 's2') },
        }),
        outboxEntry(2, diveChange('e2', 's1', T1), null, {
          serverCopy: { kind: 'dive', event: tombstone('e2'), participation: null },
        }),
      ],
    });

    await store.transaction(async (tx) => {
      await abandonLocalWrite(tx, 's1');
      await abandonLocalWrite(tx, 'e2');
    });

    const { tables } = store.snapshot();
    expect([...tables.sites.keys()]).toEqual(['s2']);
    expect([...tables.events.values()]).toEqual([syncEvent('e1', 's2')]);
    expect(tables.participations.size).toBe(0);
  });

  it('resets the retained state when the server copy is unknown or incomplete', async () => {
    const local = syncEvent('e1', 's1', { diveCenter: 'Mine' });
    const seed = {
      tables: { events: [local] },
      syncState: { cursor: 'retained', lastPulledAt: T1 },
    };
    const unknown = createMemoryLocalStore({
      ...seed,
      outbox: [outboxEntry(1, diveChange('e1', 's1', T1))],
    });
    const incomplete = createMemoryLocalStore({
      ...seed,
      outbox: [
        outboxEntry(1, diveChange('e1', 's1', T1), null, {
          serverCopy: { kind: 'dive', event: syncEvent('e1', 's1'), participation: null },
        }),
      ],
    });

    for (const store of [unknown, incomplete]) {
      expect(await store.transaction((tx) => abandonLocalWrite(tx, 'e1'))).toBe(true);
      const { outbox, tables, syncState } = store.snapshot();
      expect(outbox).toEqual([]);
      expect(tables.events.get('e1')).toEqual(local);
      expect(syncState).toEqual(INITIAL_SYNC_STATE);
    }
  });
});

describe('abandoning a dive created on the device that a pull served', () => {
  it('puts back the server’s participation in place of the local one, others untouched', async () => {
    const store = createMemoryLocalStore({
      tables: { participations: [syncParticipation('p-other', 'e2')] },
    });
    await store.transaction(async (tx) => {
      await recordDiveWrite(tx, diveWrite('E-NEW', 's1'), null);
      await tx.upsert('events', syncEvent('E-NEW', 's1'));
      await tx.upsert('participations', syncParticipation('P-LOCAL', 'E-NEW'));
    });
    // The creation reached the server, its answer did not: the pull serves it, held by the entry.
    const served = {
      event: syncEvent('e-new', 's1', { updatedAt: T2 }),
      participation: syncParticipation('p-server', 'e-new', { updatedAt: T2 }),
    };
    await applyPage(
      store,
      syncPage({ events: [served.event], participations: [served.participation] }),
    );

    await store.transaction((tx) => abandonLocalWrite(tx, 'e-new'));

    const { tables, outbox } = store.snapshot();
    expect(outbox).toEqual([]);
    expect(tables.events.get('e-new')).toEqual(served.event);
    expect([...tables.participations.keys()].sort()).toEqual(['p-other', 'p-server']);
    expect(tables.participations.get('p-server')).toEqual(served.participation);
  });
});
