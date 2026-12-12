import { focusManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@e-deep/client/http';
import { createQueryClient } from '@/shared/lib/queryClient';
import { createFakeApiClient } from '@e-deep/client/testing';
import { TestProviders } from '@/test/TestProviders';
import { useShares } from './useShares';

function wrapper(get: ApiClient['get']) {
  // The app's defaults: no refetch on focus unless a query asks for it, 60 s before stale.
  const queryClient = createQueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <TestProviders client={createFakeApiClient({ get })} queryClient={queryClient}>
        {children}
      </TestProviders>
    );
  };
}

afterEach(() => {
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe('useShares', () => {
  it('reads the proposals again when the tab comes back, once stale, as the bell does', async () => {
    const get = vi.fn(() => Promise.resolve({ shares: [] })) as ApiClient['get'];
    const { result } = renderHook(() => useShares(), { wrapper: wrapper(get) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61_000);
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(get).toHaveBeenLastCalledWith('shares', expect.any(Function), expect.anything());
  });
});
