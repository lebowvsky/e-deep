import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

interface FakeSentinel {
  released: boolean;
  release: () => Promise<void>;
}

function stubWakeLock() {
  const sentinels: FakeSentinel[] = [];
  const request = vi.fn(() => {
    const sentinel: FakeSentinel = {
      released: false,
      release: vi.fn(() => {
        sentinel.released = true;
        return Promise.resolve();
      }),
    };
    sentinels.push(sentinel);
    return Promise.resolve(sentinel);
  });
  vi.stubGlobal('navigator', { ...navigator, wakeLock: { request } });
  return { request, sentinels };
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  setVisibility('visible');
  vi.unstubAllGlobals();
});

describe('useWakeLock', () => {
  it('asks for the lock while active and releases it when inactive', async () => {
    const { request, sentinels } = stubWakeLock();
    const { rerender } = renderHook(({ active }) => useWakeLock(active), {
      initialProps: { active: true },
    });
    await act(() => Promise.resolve());

    expect(request).toHaveBeenCalledWith('screen');
    rerender({ active: false });
    expect(sentinels[0]?.released).toBe(true);
  });

  it('lets the lock go when the page is hidden, and asks again when it shows', async () => {
    const { request, sentinels } = stubWakeLock();
    renderHook(() => useWakeLock(true));
    await act(() => Promise.resolve());

    act(() => setVisibility('hidden'));
    expect(sentinels[0]?.released).toBe(true);
    await act(() => {
      setVisibility('visible');
      return Promise.resolve();
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('releases a lock granted after the dialog closed', async () => {
    const { sentinels } = stubWakeLock();
    const { unmount } = renderHook(() => useWakeLock(true));
    unmount();
    await act(() => Promise.resolve());

    expect(sentinels[0]?.released).toBe(true);
  });

  it('asks once while a request is pending, so no lock is left behind', async () => {
    const { request } = stubWakeLock();
    renderHook(() => useWakeLock(true));
    // Shown again before the first request settles.
    act(() => setVisibility('visible'));
    await act(() => Promise.resolve());

    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does nothing without the API, or while inactive', () => {
    vi.stubGlobal('navigator', {});
    expect(() => renderHook(() => useWakeLock(true))).not.toThrow();
    const { request } = stubWakeLock();
    renderHook(() => useWakeLock(false));
    expect(request).not.toHaveBeenCalled();
  });
});
