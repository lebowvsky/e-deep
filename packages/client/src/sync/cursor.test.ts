import { describe, expect, it } from 'vitest';
import { INITIAL_SYNC_STATE, retainedStateAfter } from './cursor';
import { T3 } from '../testing/sync/syncFixtures';

describe('retainedStateAfter', () => {
  it('retains nothing while more pages follow', () => {
    expect(retainedStateAfter({ hasMore: true, nextCursor: 'c1', serverTime: T3 })).toBeNull();
  });

  it('retains the cursor and the server time of the last page', () => {
    expect(retainedStateAfter({ hasMore: false, nextCursor: 'c2', serverTime: T3 })).toEqual({
      cursor: 'c2',
      lastPulledAt: T3,
    });
  });

  it('starts a device that never pulled without cursor', () => {
    expect(INITIAL_SYNC_STATE).toEqual({ cursor: null, lastPulledAt: null });
  });
});
