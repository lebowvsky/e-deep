// What the dive form writes and what the screen readers say of it.
import { FIELD_LABELS, parseClock, parseDay, type DiveFormField } from '@e-deep/client/dive-form';
import { spokenDiveDay } from '@e-deep/client/format';

import { spokenTime } from '../detailText';

/** `2026-04-09` → « 09/04/2026 » */
export const writtenDay = (day: string): string => day.split('-').reverse().join('/');

/** `2026-04-09` → « jeudi 9 avril 2026 » */
export const spokenDay = (day: string): string => `${spokenDiveDay(day)} ${day.slice(0, 4)}`;

export interface FieldIssues {
  error?: string | undefined;
  warning?: string | undefined;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** « erreur, la sortie doit être après l’immersion (14:30) », `null` without an issue. */
export function spokenIssue({ error, warning }: FieldIssues): string | null {
  if (error !== undefined) return `erreur, ${lowerFirst(error)}`;
  return warning === undefined ? null : `attention, ${lowerFirst(warning)}`;
}

interface SpokenField extends FieldIssues {
  label: string;
  required?: boolean;
  /** Between the name and the value: « en mètres ». */
  unit?: string | undefined;
  /** Left out for a text input: the system says its value itself. */
  value?: string | undefined;
  hint?: string | undefined;
}

/** « Sortie, obligatoire, 14 heures 12, erreur, la sortie doit être après… » */
export function spokenField({
  label,
  required = false,
  unit,
  value,
  hint,
  ...issues
}: SpokenField): string {
  const issue = spokenIssue(issues);
  return [
    label,
    unit,
    required ? 'obligatoire' : null,
    value,
    // An issue takes the place of the help, as on screen.
    issue ?? hint?.replaceAll(' · ', ', '),
  ]
    .filter((part) => part !== null && part !== undefined)
    .join(', ');
}

/** The value of a field as said on leaving it; `null` when empty or unreadable. */
export function spokenValue(field: DiveFormField, value: string): string | null {
  switch (field) {
    case 'date':
      return parseDay(value) === null ? null : spokenDay(value);
    case 'entryTime':
    case 'exitTime':
      return parseClock(value) === null ? null : spokenTime(value);
    case 'durationMin':
      return value === '' ? null : `${value} minutes`;
    case 'maxDepthM':
      return value === '' ? null : `${value} mètres`;
    default:
      return null;
  }
}

/** « Profondeur max, 41 mètres, attention, au-delà de 40 m… » */
export function announcedField(field: DiveFormField, value: string, issues: FieldIssues): string {
  return [FIELD_LABELS[field], spokenValue(field, value), spokenIssue(issues)]
    .filter((part) => part !== null)
    .join(', ');
}

/** « 2 champs à corriger » */
export const fieldsToFix = (count: number): string =>
  `${count} champ${count > 1 ? 's' : ''} à corriger`;
