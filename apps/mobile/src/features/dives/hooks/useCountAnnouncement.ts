import { useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Long enough not to speak over each letter typed or each step of a thumb. */
export const ANNOUNCEMENT_DELAY_MS = 700;

/** Says `message` once `trigger` has stopped changing; nothing for its first value. */
export function useCountAnnouncement(trigger: unknown, message: string): void {
  const latest = useRef(message);
  const announced = useRef(trigger);
  useEffect(() => {
    latest.current = message;
  });
  useEffect(() => {
    if (announced.current === trigger) return;
    const timer = setTimeout(() => {
      announced.current = trigger;
      AccessibilityInfo.announceForAccessibility(latest.current);
    }, ANNOUNCEMENT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [trigger]);
}
