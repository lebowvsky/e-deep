// What the log and the detail say of a dive the server does not have as it is (screens 10 and 23).
import type { UnsentState } from '@/shared/lib/localStore/logbook';
import type { IconName } from '@/shared/ui/Icon';

import type { LogbookDive } from './toLoggedDive';

interface UnsentText {
  tone: 'neutral' | 'warning';
  /** Differs between the two refusals: the colour never tells them apart. */
  icon: IconName;
  /** On the card of the dive. */
  badge: string;
  /** Read at the end of the card. */
  spoken: string;
  /** Of the banner of the detail. */
  title: string;
  message: string;
}

export const UNSENT_TEXT: Readonly<Record<UnsentState, UnsentText>> = {
  waiting: {
    tone: 'neutral',
    icon: 'waiting',
    badge: 'En attente de synchronisation',
    spoken: 'en attente de synchronisation',
    title: 'En attente de synchronisation',
    message: 'Enregistrée sur ce téléphone. Elle partira à la prochaine synchronisation.',
  },
  'to-fix': {
    tone: 'warning',
    icon: 'warning',
    badge: 'À corriger',
    spoken: 'à corriger',
    title: 'À corriger',
    message: 'Le serveur a refusé plusieurs valeurs de cette plongée. Ta saisie est gardée.',
  },
  'changed-elsewhere': {
    tone: 'warning',
    icon: 'warning',
    badge: 'Modifiée ailleurs',
    spoken: 'modifiée ailleurs',
    title: 'Modifiée ailleurs',
    message:
      'Tu vois la version du serveur : ta modification ou ta suppression n’a pas été appliquée.',
  },
  refused: {
    tone: 'warning',
    icon: 'syncFailed',
    badge: 'Refusée',
    spoken: 'refusée',
    title: 'Refusée',
    message: 'Le serveur a refusé cette modification. L’abandonner remet la version du serveur.',
  },
};

type UnsentDive = Pick<LogbookDive, 'unsent' | 'toFix' | 'isServed'>;

/** A change refused for nothing the diver entered can only be given up (design, README § 9). */
export const isAbandonable = ({ unsent, isServed }: UnsentDive): boolean =>
  unsent === 'refused' && isServed;

export const canEdit = (dive: UnsentDive): boolean => !isAbandonable(dive);

/** The message of the banner: what to fix, when it is one thing. */
export function unsentMessage(unsent: UnsentState, { toFix, isServed }: UnsentDive): string {
  // No version of the server to come back to.
  if (unsent === 'refused' && !isServed) {
    return 'Le serveur a refusé cette plongée. Elle n’est que sur ce téléphone.';
  }
  const [reason, ...others] = Object.values(toFix ?? {});
  return reason === undefined || others.length > 0
    ? UNSENT_TEXT[unsent].message
    : `${reason} Ta saisie est gardée.`;
}
