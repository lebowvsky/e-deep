import { useEffect, useRef } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { LostChange, MergedSite } from '@/shared/lib/localStore/logbook';

import { lostChangeText, mergedSiteText } from '../noticeText';

/** Says the notices of the log, once each, when they can be reached. */
export function useNoticeAnnouncement(
  lostChanges: readonly LostChange[],
  mergedSites: readonly MergedSite[],
  isVisible: boolean,
) {
  const announced = useRef(new Set<string>());
  useEffect(() => {
    if (!isVisible) return;
    const fresh = [
      ...lostChanges.map((change) => ({ id: change.id, ...lostChangeText(change) })),
      ...mergedSites.map((site) => ({ id: site.id, ...mergedSiteText(site) })),
    ].filter(({ id }) => !announced.current.has(id));
    if (fresh.length === 0) return;
    for (const { id } of fresh) announced.current.add(id);
    const texts = fresh.map(({ title, message }) => `${title}. ${message}`);
    // Queued: after the outcome of the sync that found them.
    AccessibilityInfo.announceForAccessibilityWithOptions(texts.join(' '), { queue: true });
  }, [lostChanges, mergedSites, isVisible]);
}
