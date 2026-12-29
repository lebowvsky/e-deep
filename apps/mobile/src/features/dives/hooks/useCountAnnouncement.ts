import { useCallback, useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Long enough not to speak over each letter typed or each step of a thumb. */
export const ANNOUNCEMENT_DELAY_MS = 700;

/**
 * Says `message` once `trigger` has stopped changing, after what is being read; nothing for its first value.
 * Returns how to skip the one to come, when the focus goes to the count instead.
 */
export function useCountAnnouncement(trigger: unknown, message: string): () => void {
  const latest = useRef(message);
  const announced = useRef(trigger);
  useEffect(() => {
    latest.current = message;
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (announced.current === trigger) return;
    timer.current = setTimeout(() => {
      announced.current = trigger;
      AccessibilityInfo.announceForAccessibilityWithOptions(latest.current, { queue: true });
    }, ANNOUNCEMENT_DELAY_MS);
    return () => clearTimeout(timer.current);
  }, [trigger]);
  return useCallback(() => {
    clearTimeout(timer.current);
    announced.current = trigger;
  }, [trigger]);
}
