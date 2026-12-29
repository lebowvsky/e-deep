// What the screen readers say of the log: whole words, a value with its unit.
import type { LoggedDive, MonthTotal } from '@e-deep/client/dives';
import {
  capitalize,
  formatDiveCount,
  formatFullName,
  formatMonthYear,
  formatOneDecimal,
  splitMinutes,
  spokenDiveDay,
} from '@e-deep/client/format';
import { othersInTeam } from '@e-deep/client/model';

import type { UnsentState } from '@/shared/lib/localStore/logbook';

import { UNSENT_TEXT } from './unsentText';

/** « 8 plongées trouvées », for a search */
export function foundDives(count: number): string {
  return count === 0
    ? formatDiveCount(0)
    : `${formatDiveCount(count)} trouvée${count > 1 ? 's' : ''}`;
}

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

/** 5063 → « 84 heures 23 minutes » · 48 → « 48 minutes » · 120 → « 2 heures » */
export function spokenDuration(totalMinutes: number): string {
  const { hours, minutes } = splitMinutes(totalMinutes);
  if (hours === 0) return plural(minutes, 'minute');
  return minutes === 0
    ? plural(hours, 'heure')
    : `${plural(hours, 'heure')} ${plural(minutes, 'minute')}`;
}

/** « 127 plongées, 84 heures 23 minutes » */
export function spokenTotal({ count, minutes }: MonthTotal): string {
  return `${formatDiveCount(count)}, ${spokenDuration(minutes)}`;
}

/** « Avril 2026, 2 plongées, 1 heure 40 minutes » */
export function spokenMonth(month: string, total: MonthTotal): string {
  return `${capitalize(formatMonthYear(month))}, ${spokenTotal(total)}`;
}

/** ["A", "B", "C"] → « A, B et C » */
function spokenList(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1) ?? ''}`;
}

/**
 * « Plongée 127, jeudi 9 avril, Pointe de la Revellata, Calvi, Corse, 32,4 mètres, plongée la plus
 * profonde, 48 minutes, avec Lucas Bernard et Inès Moreau ». `withYear`: outside the months.
 * `unsent`: said last, « en attente de synchronisation ».
 */
export function spokenDive(
  dive: LoggedDive,
  isDeepest: boolean,
  withYear = false,
  unsent: UnsentState | null = null,
): string {
  const others = othersInTeam(dive.team).map((member) =>
    formatFullName(member.firstName, member.lastName),
  );
  return [
    `Plongée ${dive.number}`,
    withYear ? `${spokenDiveDay(dive.date)} ${dive.date.slice(0, 4)}` : spokenDiveDay(dive.date),
    dive.site.name,
    dive.site.place?.replaceAll(' · ', ', '),
    `${formatOneDecimal(dive.depthMaxM)} mètres`,
    isDeepest ? 'plongée la plus profonde' : null,
    spokenDuration(dive.durationMin),
    others.length > 0 ? `avec ${spokenList(others)}` : null,
    unsent === null ? null : UNSENT_TEXT[unsent].spoken,
  ]
    .filter((part) => part !== null && part !== undefined)
    .join(', ');
}
