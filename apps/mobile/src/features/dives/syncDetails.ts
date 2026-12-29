// The changes the server does not have, in words, for the details of the sync (screen 61).
import { formatDiveDayMonthYear, spokenDiveDay } from '@e-deep/client/format';

import type { UnlistedChange } from '@/shared/lib/localStore/logbook';
import type { IconName } from '@/shared/ui/Icon';

import type { LogbookDive } from './toLoggedDive';
import { isAbandonable } from './unsentText';

/** What the diver can do about a blocked change. */
export type SyncItemAction = 'fix' | 'abandon' | 'choose' | 'open';

export interface SyncItem {
  /** Of the dive. */
  id: string;
  /** « n° 124 · Tombant des Américains »; its site and its date once it is out of the log. */
  title: string;
  /** « Plongée 124, Tombant des Américains » */
  spokenTitle: string;
  /** « plongée 124 »: ends the name of the buttons, which are read alone. */
  spokenDive: string;
  detail: string;
}

export interface BlockedItem extends SyncItem {
  icon: IconName;
  tone: 'warning' | 'danger';
  action: SyncItemAction | null;
}

export interface SyncDetails {
  blocked: BlockedItem[];
  waiting: SyncItem[];
}

const REFUSED = 'Refusée par le serveur. L’abandonner remet la version du serveur.';

function namesOf({ number, site }: LogbookDive) {
  return {
    title: `n° ${number} · ${site.name}`,
    spokenTitle: `Plongée ${number}, ${site.name}`,
    spokenDive: `plongée ${number}`,
  };
}

function unlistedNamesOf({ startedAt, siteName }: UnlistedChange) {
  if (startedAt === null) {
    return { title: 'Plongée', spokenTitle: 'Plongée', spokenDive: 'plongée' };
  }
  const site = siteName ?? 'Plongée';
  const spokenDate = `du ${spokenDiveDay(startedAt)} ${startedAt.slice(0, 4)}`;
  return {
    title: `${site} · ${formatDiveDayMonthYear(startedAt)}`,
    spokenTitle: `Plongée ${spokenDate}${siteName === null ? '' : `, ${siteName}`}`,
    spokenDive: `plongée ${spokenDate}`,
  };
}

function toFixDetail({ toFix }: LogbookDive): string {
  const [reason, ...others] = Object.values(toFix ?? {});
  return reason === undefined || others.length > 0
    ? 'À corriger. Le serveur a refusé plusieurs valeurs.'
    : `À corriger. ${reason}`;
}

function blockedDive(dive: LogbookDive): Pick<BlockedItem, 'detail' | 'icon' | 'tone' | 'action'> {
  if (dive.unsent === 'to-fix') {
    return { detail: toFixDetail(dive), icon: 'warning', tone: 'warning', action: 'fix' };
  }
  if (dive.unsent === 'changed-elsewhere') {
    return {
      detail: 'Modifiée ailleurs. Ta modification ou ta suppression n’a pas été appliquée.',
      icon: 'warning',
      tone: 'warning',
      action: 'choose',
    };
  }
  const refused = { icon: 'syncFailed', tone: 'danger' } as const;
  return isAbandonable(dive)
    ? { ...refused, detail: REFUSED, action: 'abandon' }
    : {
        ...refused,
        detail: 'Refusée par le serveur. Elle n’est que sur ce téléphone.',
        action: 'open',
      };
}

function blockedUnlisted({
  state,
}: UnlistedChange): Pick<BlockedItem, 'detail' | 'icon' | 'tone' | 'action'> {
  return state === 'refused'
    ? {
        detail: 'Suppression refusée par le serveur. L’abandonner remet la version du serveur.',
        icon: 'syncFailed',
        tone: 'danger',
        action: 'abandon',
      }
    : {
        detail: 'Supprimée ailleurs. Ta modification n’a pas été appliquée.',
        icon: 'warning',
        tone: 'warning',
        action: null,
      };
}

/** `dives`: the whole log, the latest first; `unlisted`: the changes it does not show. */
export function syncDetailsOf(
  dives: readonly LogbookDive[],
  unlisted: readonly UnlistedChange[],
): SyncDetails {
  const isBlocked = ({ unsent }: LogbookDive) => unsent !== null && unsent !== 'waiting';
  return {
    blocked: [
      ...dives
        .filter(isBlocked)
        .map((dive) => ({ id: dive.id, ...namesOf(dive), ...blockedDive(dive) })),
      ...unlisted
        .filter(({ state }) => state !== 'waiting')
        .map((change) => ({
          id: change.id,
          ...unlistedNamesOf(change),
          ...blockedUnlisted(change),
        })),
    ],
    waiting: [
      ...dives
        .filter(({ unsent }) => unsent === 'waiting')
        .map((dive) => ({
          id: dive.id,
          ...namesOf(dive),
          detail: dive.isServed ? 'Modification' : 'Nouvelle plongée',
        })),
      ...unlisted
        .filter(({ state }) => state === 'waiting')
        .map((change) => ({
          id: change.id,
          ...unlistedNamesOf(change),
          detail: change.isDeletion ? 'Suppression' : 'Modification',
        })),
    ],
  };
}
