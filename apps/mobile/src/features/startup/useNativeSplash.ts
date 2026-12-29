import { hide, preventAutoHideAsync } from 'expo-splash-screen';
import { useEffect } from 'react';

// Before the first render. A failure only lets the native screen go a little early.
preventAutoHideAsync().catch(() => undefined);

/**
 * Keeps the native splash screen until the app has something else to show than `StartupScreen`, which
 * is the same image. On Android the symbol still goes out for a frame or two as the native one leaves.
 */
export function useNativeSplash(isStarting: boolean): void {
  useEffect(() => {
    if (!isStarting) hide();
  }, [isStarting]);
}
