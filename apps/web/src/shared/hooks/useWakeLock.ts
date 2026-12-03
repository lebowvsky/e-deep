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

    let pending = false;

    const request = async () => {
      // One lock at a time: a page shown again while a request is pending asks nothing more.
      if (document.visibilityState !== 'visible' || pending || sentinel) return;
      pending = true;
      try {
        const lock = await navigator.wakeLock.request('screen');
        // Released while the request was pending (closed, or hidden again): let it go at once.
        if (released || document.visibilityState !== 'visible') void lock.release();
        else sentinel = lock;
      } catch {
        // Refused (battery saver, no permission): the screen may sleep, nothing else to do.
      } finally {
        pending = false;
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
