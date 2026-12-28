// The sync in words, for the line under the title of the log (screens 10 and 60).
import { formatTimeAgo } from '@e-deep/client/format';

import type { IconName } from '@/shared/ui/Icon';

import type { SyncIssue, SyncSnapshot } from './syncController';

export const FINISH_ON_THE_WEB = 'Termine ton inscription sur edeep-diving.com, puis reviens ici.';
export const APP_OUTDATED = 'Cette version de l’app est trop ancienne pour synchroniser.';

export interface SyncStatus {
  tone: 'success' | 'neutral' | 'danger';
  icon: IconName;
  label: string;
  /** Beside the badge: when the last sync ended. */
  detail: string | null;
  /** Under the badge. */
  note: string | null;
  /** What a screen reader says for the badge and its detail. */
  spoken: string;
  canRetry: boolean;
}

/** « il y a 2 min » → « il y a 2 minutes », « il y a 1 h » → « il y a 1 heure » */
export function spokenTimeAgo(timeAgo: string): string {
  return timeAgo.replace(/(\d+) (min|h)$/, (_match, count: string, unit: string) => {
    const word = unit === 'min' ? 'minute' : 'heure';
    return `${count} ${word}${Number(count) > 1 ? 's' : ''}`;
  });
}

/** What the diver can do about a failed sync; `null` when trying again is all there is. */
export function noteOf(issue: SyncIssue): string | null {
  if (issue === 'finish-on-web') return FINISH_ON_THE_WEB;
  return issue === 'client-outdated' ? APP_OUTDATED : null;
}

/** The state of the sync of a log already on the device; `null` before its first cycle. */
export function syncStatusOf(
  { isRunning, issue, lastPulledAt }: Pick<SyncSnapshot, 'isRunning' | 'issue' | 'lastPulledAt'>,
  now: Date,
): SyncStatus | null {
  if (isRunning) {
    const status = { tone: 'neutral', icon: 'sync', detail: null, canRetry: false } as const;
    // The log is there, but its sync state was reset: it is being downloaded whole again.
    return lastPulledAt === null
      ? {
          ...status,
          label: 'Resynchronisation complète…',
          note: 'Plus longue que d’habitude. Tu peux lire ton carnet pendant ce temps.',
          spoken: 'Resynchronisation complète en cours',
        }
      : {
          ...status,
          label: 'Synchronisation…',
          note: null,
          spoken: 'Synchronisation en cours',
        };
  }
  if (issue !== null) {
    return {
      tone: 'danger',
      icon: 'syncFailed',
      label: 'Échec de la synchronisation',
      detail: null,
      note: noteOf(issue),
      spoken: 'Échec de la synchronisation',
      canRetry: issue !== 'client-outdated',
    };
  }
  if (lastPulledAt === null) return null;
  const timeAgo = formatTimeAgo(lastPulledAt, now);
  return {
    tone: 'success',
    icon: 'syncDone',
    label: 'À jour',
    detail: timeAgo,
    note: null,
    spoken: `À jour, synchronisé ${spokenTimeAgo(timeAgo)}`,
    canRetry: false,
  };
}
