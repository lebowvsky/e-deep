import { describe, expect, it } from 'vitest';
import {
  createMemoryLocalStore,
  outboxEntry,
  siteChange,
  siteTombstone,
  syncEvent,
  syncPage,
  syncPushAnswer,
  syncSite,
  T1,
} from '../testing';
import { applyPage } from './applyPage';
import { applyPushResults } from './push';
import { dismissSiteMerge } from './siteMerges';
import { NEVER_SERVED } from './syncInstants';

const merged = (from: string, into: string) => syncPage({ sites: [siteTombstone(from, into)] });
const twoSites = () =>
  createMemoryLocalStore({ tables: { sites: [syncSite('s1'), syncSite('s2')] } });

describe('the notice of a merged site', () => {
  it('keeps the name of the site that goes, once, until it is read', async () => {
    const store = twoSites();
    await applyPage(store, merged('S1', 's2'));
    const notice = { id: 's1', name: syncSite('s1').name, intoId: 's2' };
    expect(store.snapshot().siteMerges).toEqual([notice]);

    await dismissSiteMerge(store, 'S1');
    // The same page served again: the site is gone, there is nothing new to tell.
    await applyPage(store, merged('s1', 's2'));
    expect(store.snapshot().siteMerges).toEqual([]);
  });

  it('tells nothing of a site the device never had, nor of one only deleted', async () => {
    const store = twoSites();
    await applyPage(store, merged('never', 's2'));
    await applyPage(store, syncPage({ sites: [siteTombstone('s1')] }));
    expect(store.snapshot().siteMerges).toEqual([]);
  });

  it('does not come back with the row a dive saved after the merge put back', async () => {
    const store = twoSites();
    await applyPage(store, merged('s1', 's2'));
    await dismissSiteMerge(store, 's1');
    await store.transaction((tx) =>
      tx.upsert('sites', syncSite('s1', { updatedAt: NEVER_SERVED })),
    );
    await applyPage(store, merged('s1', 's2'));

    const { siteMerges, tables } = store.snapshot();
    expect(siteMerges).toEqual([]);
    expect([...tables.sites.keys()]).toEqual(['s2']);
  });

  it('leads to the last site of a chain the server already followed', async () => {
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2'), syncSite('s3')] },
    });
    await applyPage(
      store,
      syncPage({ sites: [siteTombstone('s2', 's3'), siteTombstone('s1', 's3')] }),
    );
    expect(store.snapshot().siteMerges.map(({ intoId }) => intoId)).toEqual(['s3', 's3']);
  });

  it('leads to the last site of a chain received step by step', async () => {
    const store = createMemoryLocalStore({
      tables: {
        sites: [syncSite('s1'), syncSite('s2'), syncSite('s3')],
        events: [syncEvent('e1', 's1')],
      },
    });
    await applyPage(store, merged('s1', 's2'));
    await applyPage(store, merged('s2', 's3'));

    const { siteMerges, tables } = store.snapshot();
    expect(siteMerges.map(({ id, intoId }) => [id, intoId])).toEqual([
      ['s1', 's3'],
      ['s2', 's3'],
    ]);
    expect(tables.events.get('e1')?.siteId).toBe('s3');
  });

  it('waits for the push of a site changed here, then is told', async () => {
    const store = createMemoryLocalStore({
      tables: { sites: [syncSite('s1'), syncSite('s2')] },
      outbox: [outboxEntry(1, siteChange('s1', T1))],
    });
    await applyPage(store, merged('s1', 's2'));
    expect(store.snapshot().siteMerges).toEqual([]);

    await applyPushResults(
      store,
      store.snapshot().outbox,
      syncPushAnswer([
        {
          status: 'rejected',
          id: 's1',
          reason: 'merged',
          current: { kind: 'site', row: siteTombstone('s1', 's2') },
        },
      ]),
    );
    expect(store.snapshot().siteMerges).toMatchObject([{ id: 's1', intoId: 's2' }]);
  });
});
