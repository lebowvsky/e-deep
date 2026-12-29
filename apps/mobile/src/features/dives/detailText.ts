// The facts of the dive detail in words, shown and spoken. The values are those of the web
// (`@e-deep/client/dives`); a value not entered shows « — » and is never read as a dash.
import {
  CURRENT_STRENGTH_LABELS,
  decompressionLabel,
  entryFact,
  gasFact,
  pressureFact,
  repetitiveLabel,
  safetyStopFact,
  suitFact,
  surfaceCaption,
  tankFact,
  waterFact,
  weatherFact,
  weightFact,
  type FactContent,
} from '@e-deep/client/dives';
import {
  formatExitTime,
  formatImmersionTime,
  formatMeasure,
  spokenDiveDay,
} from '@e-deep/client/format';
import { SEA_STATE_LABELS } from '@e-deep/client/model';

import { spokenDuration } from './diveText';
import type { LogbookDive } from './toLoggedDive';

export const MISSING = '—';

/** A « label, value » line, read as one element. */
export interface Fact {
  label: string;
  value: string;
  /** Secondary line under the value: « 140 bar consommés ». */
  note?: string | undefined;
  spoken: string;
  isMissing?: boolean;
}

/** One of the four measures at the top. */
export interface Measure extends Omit<Fact, 'note'> {
  unit?: string;
  caption?: string | undefined;
}

const missing = (label: string, words = 'non renseigné') => ({
  label,
  value: MISSING,
  spoken: `${label}, ${words}`,
  isMissing: true,
});

const spokenLine = (...parts: (string | null | undefined)[]) =>
  parts.filter((part) => part !== null && part !== undefined).join(', ');

function toFact(label: string, content: FactContent | null, missingWords?: string): Fact {
  if (content === null) return missing(label, missingWords);
  const isText = content.kind === 'text';
  const spokenNote = isText || content.noteSpoken !== false ? content.note : undefined;
  return {
    label,
    value: isText
      ? content.text
      : content.value + (content.unit === undefined ? '' : ` ${content.unit}`),
    note: content.note,
    spoken: spokenLine(label, isText ? content.text : content.srText, spokenNote),
  };
}

const textFact = (label: string, text: string | null, missingWords?: string): Fact =>
  toFact(label, text === null ? null : { kind: 'text', text }, missingWords);

/** « 10:12 » → « 10 heures 12 » · « 11:00 » → « 11 heures » */
export function spokenTime(time: string): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const hour = `${hours} ${hours > 1 ? 'heures' : 'heure'}`;
  return minutes === 0 ? hour : `${hour} ${minutes}`;
}

/** « jeudi 9 avril 2026 · 10:12 », at the time of the place (D-10). */
export function dateLine({ date, utcOffsetMinutes }: LogbookDive) {
  const day = `${spokenDiveDay(date)} ${date.slice(0, 4)}`;
  const time = formatImmersionTime(date, utcOffsetMinutes);
  return { text: `${day} · ${time}`, spoken: `${day} à ${spokenTime(time)}` };
}

/** Thresholds of the design (README § 9), in metres. */
export function visibilityLabel(visibilityM: number): string {
  if (visibilityM < 5) return 'Faible';
  if (visibilityM < 15) return 'Moyenne';
  return visibilityM < 25 ? 'Bonne' : 'Excellente';
}

/** The four measures, the depth first. */
export function measuresOf(dive: LogbookDive, isRecord: boolean): Measure[] {
  const { depthMaxM, durationMin, temperatureC, surfaceTemperatureC, visibilityM } = dive;
  const depth = formatMeasure(depthMaxM);
  const exit = formatExitTime(dive.date, dive.utcOffsetMinutes, durationMin);
  const surface = surfaceCaption(surfaceTemperatureC) ?? undefined;
  const surfaceSpoken =
    surfaceTemperatureC === null
      ? undefined
      : `${formatMeasure(surfaceTemperatureC)} degrés en surface`;
  return [
    {
      label: 'Profondeur max',
      value: depth,
      unit: 'm',
      caption: isRecord ? 'Ton record personnel' : undefined,
      spoken: spokenLine(
        'Profondeur max',
        `${depth} mètres`,
        isRecord ? 'ton record personnel' : null,
      ),
    },
    {
      label: 'Durée',
      value: String(durationMin),
      unit: 'min',
      caption: `Sortie à ${exit}`,
      spoken: `Durée, ${spokenDuration(durationMin)}, sortie à ${spokenTime(exit)}`,
    },
    temperatureC === null
      ? {
          ...missing('Eau au fond', 'non renseignée'),
          caption: surface,
          spoken: spokenLine('Eau au fond', 'non renseignée', surfaceSpoken),
        }
      : {
          label: 'Eau au fond',
          value: formatMeasure(temperatureC),
          unit: '°C',
          caption: surface,
          spoken: spokenLine('Eau au fond', `${formatMeasure(temperatureC)} degrés`, surfaceSpoken),
        },
    visibilityM === null
      ? missing('Visibilité', 'non renseignée')
      : {
          label: 'Visibilité',
          value: formatMeasure(visibilityM),
          unit: 'm',
          caption: visibilityLabel(visibilityM),
          spoken: `Visibilité, ${formatMeasure(visibilityM)} mètres, ${visibilityLabel(visibilityM).toLowerCase()}`,
        },
  ];
}

export function runFacts({ safetyStop, hadDecompression, isRepetitive }: LogbookDive): Fact[] {
  return [
    toFact('Palier de sécurité', safetyStopFact(safetyStop)),
    textFact('Paliers de décompression', decompressionLabel(hadDecompression)),
    textFact(
      'Plongée successive',
      isRepetitive === null ? null : repetitiveLabel(isRepetitive),
      'non renseigné',
    ),
  ];
}

export function equipmentFacts({ gasMix, equipment }: LogbookDive): Fact[] {
  return [
    toFact('Gaz', gasFact(gasMix, equipment.o2Percent)),
    toFact('Bloc', tankFact(equipment.tankVolumeL, equipment.tankMaterial)),
    toFact(
      'Pression',
      pressureFact(equipment.startPressureBar, equipment.endPressureBar),
      'non renseignée',
    ),
    toFact(
      'Combinaison',
      suitFact(equipment.suitThicknessMm, equipment.suitType),
      'non renseignée',
    ),
    toFact('Lest', weightFact(equipment.weightKg)),
  ];
}

export function conditionsFacts(dive: LogbookDive): Fact[] {
  const { conditions, surfaceTemperatureC, temperatureC } = dive;
  const { weather, airTemperatureC, seaState, currentStrength, diveCenter } = conditions;
  return [
    toFact('Type', entryFact(conditions)),
    toFact('Météo', weatherFact(weather, airTemperatureC), 'non renseignée'),
    textFact('Mer', seaState === null ? null : SEA_STATE_LABELS[seaState], 'non renseignée'),
    textFact('Courant', currentStrength === null ? null : CURRENT_STRENGTH_LABELS[currentStrength]),
    toFact('Eau', waterFact(surfaceTemperatureC, temperatureC), 'non renseignée'),
    textFact('Structure', diveCenter, 'non renseignée'),
  ];
}

export const COMPLETIONS = {
  run: 'Compléter le déroulé',
  equipment: 'Compléter l’équipement et le gaz',
  conditions: 'Compléter les conditions',
  notes: 'Compléter les notes et observations',
} as const;

/** The sections of the detail that the form completes. */
export type CompletedSection = keyof typeof COMPLETIONS;

/** The sections that show a « — »; the measures « Eau au fond » and « Visibilité » are conditions. */
export function incompleteSections(dive: LogbookDive): CompletedSection[] {
  const hasGap = (facts: readonly Fact[]) => facts.some(({ isMissing }) => isMissing === true);
  const gaps: Record<CompletedSection, boolean> = {
    // Not « Plongée successive »: its switch cannot answer « non » to an unknown.
    run: dive.safetyStop === null,
    equipment: hasGap(equipmentFacts(dive)),
    conditions:
      hasGap(conditionsFacts(dive)) || dive.temperatureC === null || dive.visibilityM === null,
    notes: (dive.notes ?? '') === '' && dive.observations.length === 0,
  };
  return SECTIONS.filter((section) => gaps[section]);
}

const SECTIONS = ['run', 'equipment', 'conditions', 'notes'] as const;

/** The diver's figures on the site of the dive. */
export function siteFacts({ diveCount, maxDepthM }: { diveCount: number; maxDepthM: number }) {
  const depth = formatMeasure(maxDepthM);
  return [
    textFact('Tes plongées ici', String(diveCount)),
    {
      label: 'Ta profondeur max ici',
      value: `${depth} m`,
      spoken: `Ta profondeur max ici, ${depth} mètres`,
    },
  ];
}
