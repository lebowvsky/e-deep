// What the dive form writes and what the screen readers say of it.
import {
  DIVE_FORM_SECTIONS,
  FIELD_LABELS,
  parseClock,
  parseDay,
  SECTION_TITLES,
  type DiveFormField,
  type DiveFormSection,
  type SectionStatus,
  type SurfaceIntervalProposal,
} from '@e-deep/client/dive-form';
import { spokenDiveDay, splitMinutes } from '@e-deep/client/format';

import { spokenTime } from '../detailText';
import { isNumberField, NUMBER_FIELDS } from './numberFields';

/** The names of the native mockups: a phone has the room the summary of the web lacks. */
export const FIELD_NAMES: Record<DiveFormField, string> = {
  ...FIELD_LABELS,
  tankVolumeL: 'Volume du bloc',
  suitThicknessMm: 'Épaisseur de la combinaison',
  surfaceTemperatureC: 'Eau en surface',
  bottomTemperatureC: 'Eau au fond',
  species: 'Espèces observées',
};
export const SECTION_NAMES: Record<DiveFormSection, string> = {
  ...SECTION_TITLES,
  equipment: 'Équipement et gaz',
  notes: 'Notes et observations',
};

export type SectionState = SectionStatus['status'] | 'to-fix';

const SPOKEN_STATES: Record<SectionState, string> = {
  complete: 'complète',
  partial: 'partielle',
  empty: 'vide',
  'to-fix': 'à corriger',
};

export const sectionNumber = (section: DiveFormSection): number =>
  DIVE_FORM_SECTIONS.indexOf(section) + 1;

/** « Déroulé, section 2 sur 6, vide »; the first section is always open and says no state. */
export function spokenSection(section: DiveFormSection, state?: SectionState): string {
  const place = `section ${sectionNumber(section)} sur ${DIVE_FORM_SECTIONS.length}`;
  return [SECTION_NAMES[section], place, ...(state ? [SPOKEN_STATES[state]] : [])].join(', ');
}

/** « proposé : 3 heures 30 après la plongée 127 » */
export function spokenProposal({ intervalMin, previousNumber }: SurfaceIntervalProposal): string {
  const { hours, minutes } = splitMinutes(intervalMin);
  const interval =
    hours === 0
      ? `${minutes} ${minutes > 1 ? 'minutes' : 'minute'}`
      : spokenTime(`${hours}:${minutes}`);
  return `proposé : ${interval} après la plongée ${previousNumber}`;
}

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
    default:
      return value === '' || !isNumberField(field)
        ? null
        : `${value} ${NUMBER_FIELDS[field].unit.spoken}`;
  }
}

/** « Profondeur max, 41 mètres, attention, au-delà de 40 m… » */
export function announcedField(field: DiveFormField, value: string, issues: FieldIssues): string {
  return [FIELD_NAMES[field], spokenValue(field, value), spokenIssue(issues)]
    .filter((part) => part !== null)
    .join(', ');
}

/** « 2 champs à corriger » */
export const fieldsToFix = (count: number): string =>
  `${count} champ${count > 1 ? 's' : ''} à corriger`;
