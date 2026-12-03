import { useEffect } from 'react';

/**
 * Keeps the screen on while `active` (a QR shown to someone), when the browser offers the Screen
 * Wake Lock API; nothing otherwise. The lock is released when `active` turns false or on unmount;
 * the browser drops it when the page is hidden, so it is asked again when the page shows again.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let released = false;

    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        // Released while the request was pending (closed at once): let it go at once.
        if (released) void lock.release();
        else sentinel = lock;
      } catch {
        // Refused (battery saver, no permission): the screen may sleep, nothing else to do.
      }
    };

    const release = () => {
      const lock = sentinel;
      sentinel = null;
      if (lock && !lock.released) void lock.release();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void request();
      else release();
    };

    void request();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      release();
    };
  }, [active]);
}
