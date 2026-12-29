// The sync in words, for the line under the title of the log (screens 10 and 60).
import { formatTimeAgo } from '@e-deep/client/format';

import type { LocalChanges } from '@/shared/lib/localStore/logbook';
import type { IconName } from '@/shared/ui/Icon';

import type { SyncIssue, SyncSnapshot } from './syncController';

export const FINISH_ON_THE_WEB = 'Termine ton inscription sur edeep-diving.com, puis reviens ici.';
export const APP_OUTDATED = 'Cette version de l’app est trop ancienne pour synchroniser.';

export interface SyncStatus {
  tone: 'success' | 'neutral' | 'warning' | 'danger';
  icon: IconName;
  label: string;
  /** After the label, in the warning tone with its icon: « 2 bloquées ». */
  blockedLabel?: string;
  /** Beside the badge: when the last sync ended. */
  detail: string | null;
  /** Under the badge. */
  note: string | null;
  /** What a screen reader says for the badge alone. */
  stateSpoken: string;
  /** The same with its detail and what a press opens. */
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

const SEE_DETAILS = 'voir le détail';
const SEE_SYNC_DETAILS = `${SEE_DETAILS} de la synchronisation`;

const NO_CHANGES: LocalChanges = { waiting: 0, blocked: 0 };

const blockedText = (count: number) => `${count} bloquée${count > 1 ? 's' : ''}`;

/** « 3 modifications en attente, 2 bloquées » ; « À jour » without any. */
export function spokenChanges({ waiting, blocked }: LocalChanges): string {
  const modifications = (count: number) => `${count} modification${count > 1 ? 's' : ''}`;
  if (waiting === 0 && blocked === 0) return 'À jour';
  if (waiting === 0) return `${modifications(blocked)} bloquée${blocked > 1 ? 's' : ''}`;
  const text = `${modifications(waiting)} en attente`;
  return blocked === 0 ? text : `${text}, ${blockedText(blocked)}`;
}

/** After a failure: what the diver entered is not lost. */
function keptNote({ waiting, blocked }: LocalChanges): string | null {
  const count = waiting + blocked;
  if (count === 0) return null;
  return count === 1
    ? 'Ta modification reste sur l’appareil.'
    : `Tes ${count} modifications restent sur l’appareil.`;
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
  changes: LocalChanges = NO_CHANGES,
): SyncStatus | null {
  if (isRunning) {
    const status = { tone: 'neutral', icon: 'sync', detail: null, canRetry: false } as const;
    // The log is there, but its sync state was reset: it is being downloaded whole again.
    return lastPulledAt === null
      ? {
          ...status,
          label: 'Resynchronisation complète…',
          note: 'Plus longue que d’habitude. Tu peux lire ton carnet pendant ce temps.',
          stateSpoken: 'Resynchronisation complète en cours',
          spoken: `Resynchronisation complète en cours, ${SEE_DETAILS}`,
        }
      : {
          ...status,
          label: 'Synchronisation…',
          note: null,
          stateSpoken: 'Synchronisation en cours',
          spoken: `Synchronisation en cours, ${SEE_DETAILS}`,
        };
  }
  if (issue !== null) {
    return {
      tone: 'danger',
      icon: 'syncFailed',
      label: 'Échec de la synchronisation',
      detail: null,
      note: noteOf(issue) ?? keptNote(changes),
      stateSpoken: 'Échec de la synchronisation',
      spoken: `Échec de la synchronisation, ${SEE_DETAILS}`,
      canRetry: issue !== 'client-outdated',
    };
  }
  if (changes.waiting > 0 || changes.blocked > 0) {
    const status = {
      detail: null,
      note: null,
      stateSpoken: spokenChanges(changes),
      spoken: `${spokenChanges(changes)}, ${SEE_SYNC_DETAILS}`,
      canRetry: false,
    } as const;
    const blocked = blockedText(changes.blocked);
    if (changes.waiting === 0) {
      return { ...status, tone: 'warning', icon: 'warning', label: blocked };
    }
    return {
      ...status,
      tone: 'neutral',
      icon: 'waiting',
      label: `${changes.waiting} en attente`,
      ...(changes.blocked > 0 ? { blockedLabel: blocked } : {}),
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
    stateSpoken: 'À jour',
    spoken: `À jour, ${spokenTimeAgo(timeAgo)}, ${SEE_SYNC_DETAILS}`,
    canRetry: false,
  };
}
