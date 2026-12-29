// Dive form — values of each mode: new, duplicated, edited, and « Reprendre » of the suggestion.
import { formatNumberInputValue } from '../format';
import { othersInTeam } from '../model';
import type { DiveDetailView, LoggedDive } from '../dives';
import { fromGasMix, type DiveFormUpdate } from './convert';
import { emptyDiveFormValues, type DiveFormValues, type TeamMemberValue } from './model';
import { exitFromDuration, splitLocalIso } from './timeLink';

/** How the form was opened: decides the defaults, the draft key and what saving does. */
export type DiveFormMode =
  | { kind: 'new' }
  | { kind: 'duplicate'; sourceId: string }
  /** A dive proposed by a connection (`/dives/new?share=`, D80). */
  | { kind: 'share'; shareId: string }
  | { kind: 'edit'; diveId: string };

/** What the form reads of a dive: a device holds no more of it. */
export type EditedDive = Omit<DiveDetailView, 'sharedBy' | 'createdAt'>;

const SUGGESTION_WINDOW_MS = 48 * 3_600_000;

const numberValue = (value: number | null): string =>
  value === null ? '' : formatNumberInputValue(value);

/** A new dive: everything empty, but today. */
export function newDiveValues({ today }: { today: string }): DiveFormValues {
  return { ...emptyDiveFormValues(), date: today };
}

function toTeamValues(dive: Pick<DiveDetailView, 'team'>): TeamMemberValue[] {
  return othersInTeam(dive.team).map((member) => ({
    key: member.id,
    id: member.id,
    firstName: member.firstName,
    lastName: member.lastName,
    level: member.level?.code ?? '',
  }));
}

/** The part a duplicate or « Reprendre » copies: dive team, equipment and conditions. */
export type CarriedValues = Pick<
  DiveFormValues,
  | 'team'
  | 'gas'
  | 'o2Percent'
  | 'tankVolumeL'
  | 'tankMaterial'
  | 'startPressureBar'
  | 'suitThicknessMm'
  | 'suitType'
  | 'weightKg'
  | 'entryType'
  | 'timeOfDay'
  | 'diveCenter'
  | 'weather'
  | 'airTemperatureC'
  | 'seaState'
  | 'currentStrength'
  | 'surfaceTemperatureC'
  | 'bottomTemperatureC'
  | 'visibilityM'
>;

/**
 * Dive team, equipment and conditions of `dive`. Never the times, depth, duration, stops, notes
 * nor species, nor the end pressure (a measure of that dive): the start pressure is the fill.
 */
export function carriedValues(dive: EditedDive): CarriedValues {
  const { conditions, equipment } = dive;
  return {
    team: toTeamValues(dive),
    ...fromGasMix(dive.gasMix, dive.gasMix === 'OTHER' ? equipment.o2Percent : null),
    tankVolumeL: numberValue(equipment.tankVolumeL),
    tankMaterial: equipment.tankMaterial,
    startPressureBar: numberValue(equipment.startPressureBar),
    suitThicknessMm: numberValue(equipment.suitThicknessMm),
    suitType: equipment.suitType,
    weightKg: numberValue(equipment.weightKg),
    entryType: conditions.entryType,
    timeOfDay: conditions.timeOfDay,
    diveCenter: conditions.diveCenter ?? '',
    weather: conditions.weather,
    airTemperatureC: numberValue(conditions.airTemperatureC),
    seaState: conditions.seaState,
    currentStrength: conditions.currentStrength,
    surfaceTemperatureC: numberValue(dive.surfaceTemperatureC),
    bottomTemperatureC: numberValue(dive.temperatureC),
    visibilityM: numberValue(dive.visibilityM),
  };
}

/** Duplicate: a new dive (today) with the site and what `carriedValues` copies. */
export function duplicateDiveValues(
  source: DiveDetailView,
  defaults: { today: string },
): DiveFormValues {
  return {
    ...newDiveValues(defaults),
    site: { id: source.site.id, name: source.site.name },
    ...carriedValues(source),
  };
}

/** Edit: every value of the dive, the exit computed from the immersion and the duration. */
export function editDiveValues(dive: EditedDive): DiveFormValues {
  const { day, clock } = splitLocalIso(dive.date);
  const { equipment } = dive;
  return {
    ...emptyDiveFormValues(),
    ...carriedValues(dive),
    site: { id: dive.site.id, name: dive.site.name },
    date: day,
    entryTime: clock,
    // The dive exists: going past midnight is accepted whatever its moment.
    exitTime: exitFromDuration(clock, dive.durationMin, true) ?? '',
    durationMin: String(dive.durationMin),
    maxDepthM: numberValue(dive.depthMaxM),
    safetyStop: dive.safetyStop !== null,
    safetyStopDurationMin: numberValue(dive.safetyStop?.durationMin ?? null),
    safetyStopDepthM: numberValue(dive.safetyStop?.depthM ?? null),
    stopsOk: dive.stopsOk,
    decompression: dive.hadDecompression,
    repetitive: dive.isRepetitive === true,
    endPressureBar: numberValue(equipment.endPressureBar),
    notes: dive.notes ?? '',
    species: dive.observations.map(({ label }) => label),
  };
}

/** What saving an edited dive needs from it: its id, its offset and the species counts. */
export function editTarget(dive: EditedDive): DiveFormUpdate {
  return {
    kind: 'update',
    diveId: dive.id,
    utcOffsetMinutes: dive.utcOffsetMinutes,
    observationCounts: new Map(
      dive.observations.flatMap(({ label, count }) =>
        count === null ? [] : [[label, count] as const],
      ),
    ),
    isRepetitive: dive.isRepetitive,
    baseUpdatedAt: dive.updatedAt,
  };
}

/**
 * Suggestion of a new dive: the latest dive of the log if it started less than 48 h ago (« Reprendre
 * la palanquée, l'équipement et les conditions de #127 ? »).
 */
export function findResumeSuggestion(log: readonly LoggedDive[], now: Date): LoggedDive | null {
  let latest: LoggedDive | null = null;
  for (const dive of log) {
    if (latest === null || Date.parse(dive.date) > Date.parse(latest.date)) latest = dive;
  }
  if (latest === null) return null;
  const elapsed = now.getTime() - Date.parse(latest.date);
  return elapsed >= 0 && elapsed < SUGGESTION_WINDOW_MS ? latest : null;
}
