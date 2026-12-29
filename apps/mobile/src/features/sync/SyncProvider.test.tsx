import { act, render } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';

import { useSession, type Session } from '@/features/auth/session/SessionProvider';
import { queryClient } from '@/shared/lib/query/queryClient';

import { createSyncController, type SyncController, type SyncSnapshot } from './syncController';
import { SyncProvider } from './SyncProvider';

jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('./syncController', () => ({ createSyncController: jest.fn() }));

const IDLE: SyncSnapshot = {
  isRunning: false,
  receivedDives: 0,
  hasLog: true,
  lastPulledAt: null,
  issue: null,
};
let snapshot: SyncSnapshot;
let notify: () => void;
let throttledUntil: number;
const run = jest.fn<Promise<void>, Parameters<SyncController['run']>>();

/** The end of a cycle, as the controller publishes it. */
const end = (issue: SyncSnapshot['issue']) =>
  act(() => {
    snapshot = { ...snapshot, isRunning: false, issue };
    notify();
  });

beforeEach(() => {
  jest.useFakeTimers();
  run.mockReset().mockResolvedValue(undefined);
  snapshot = IDLE;
  throttledUntil = 0;
  jest.mocked(createSyncController).mockReturnValue({
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      notify = listener;
      return () => undefined;
    },
    run,
    throttledForMs: () => Math.max(0, throttledUntil - Date.now()),
  });
  jest.mocked(useSession).mockReturnValue({ status: 'signed-in' } as Session);
});
afterEach(() => {
  jest.useRealTimers();
});

const provider = () => (
  <QueryClientProvider client={queryClient}>
    <SyncProvider>{null}</SyncProvider>
  </QueryClientProvider>
);

describe('SyncProvider', () => {
  it('syncs again by itself once the wait of a 429 is over', async () => {
    await render(provider());
    expect(run).toHaveBeenCalledTimes(1);

    throttledUntil = Date.now() + 30_000;
    await end('throttled');
    await act(() => jest.advanceTimersByTimeAsync(29_000));
    expect(run).toHaveBeenCalledTimes(1);
    await act(() => jest.advanceTimersByTimeAsync(1_000));

    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.lastCall?.[1]).toBe('automatic');
  });

  it('does not after another failure, nor once the session is left', async () => {
    const { unmount } = await render(provider());
    await end('unreachable');
    await act(() => jest.advanceTimersByTimeAsync(3_600_000));
    expect(run).toHaveBeenCalledTimes(1);

    throttledUntil = Date.now() + 30_000;
    await end('throttled');
    await unmount();
    await act(() => jest.advanceTimersByTimeAsync(3_600_000));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
