import { useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { LostChange } from '@/shared/lib/localStore/logbook';

import { lostChangeText } from '../lostChangeText';

/** Says the changes lost with their dives, once each, when their notices can be reached. */
export function useLostChangeAnnouncement(changes: readonly LostChange[], isVisible: boolean) {
  const announced = useRef(new Set<string>());
  useEffect(() => {
    if (!isVisible) return;
    const fresh = changes.filter(({ id }) => !announced.current.has(id));
    if (fresh.length === 0) return;
    for (const { id } of fresh) announced.current.add(id);
    const texts = fresh.map(lostChangeText).map(({ title, message }) => `${title}. ${message}`);
    // Queued: after the outcome of the sync that found them.
    AccessibilityInfo.announceForAccessibilityWithOptions(texts.join(' '), { queue: true });
  }, [changes, isVisible]);
}
