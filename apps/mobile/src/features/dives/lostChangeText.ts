// What the log says of a change lost with its dive (screen 63).
import { formatLongDate } from '@e-deep/client/format';

import type { LostChange } from '@/shared/lib/localStore/logbook';
import type { IconName } from '@/shared/ui/Icon';

export interface LostChangeText {
  icon: IconName;
  title: string;
  message: string;
}

/** A dive out of the log has no number: its site and its date name it. */
export function lostChangeText({
  reason,
  isDeletion,
  startedAt,
  siteName,
}: LostChange): LostChangeText {
  // The day written in its date, whatever the time zone of the device: noon there, as local time.
  const date = startedAt === null ? null : formatLongDate(`${startedAt.slice(0, 10)}T12:00:00`);
  if (reason === 'purged') {
    const dive = [date === null ? 'La plongée' : `La plongée du ${date}`, siteName]
      .filter((part) => part !== null)
      .join(', ');
    return {
      icon: 'warning',
      title: 'Une modification a été abandonnée',
      message: `Ton appareil est resté longtemps hors ligne. ${dive}, n’existe plus sur le serveur : ta modification n’a pas pu être envoyée.`,
    };
  }
  const dive = [siteName, date].filter((part) => part !== null).join(', ');
  const outcome = isDeletion
    ? 'tu l’avais aussi supprimée ici.'
    : 'ta modification n’a pas été appliquée.';
  return {
    icon: 'delete',
    title: 'Plongée supprimée ailleurs',
    message: `${dive === '' ? '' : `${dive}. `}Cette plongée a été supprimée ailleurs : ${outcome}`,
  };
}
