// Dive form — the draft an app keeps on the device: its shape, and the check of what comes back.
//
// Stored data is untrusted (another version of the app wrote it): it goes through a guard and is
// ignored when it does not match. Where it is stored is each app's business. The web still has its
// own copy of these rules (`draftStore.ts`).
import {
  isArrayOf,
  isBoolean,
  isNullable,
  isNullableOneOf,
  isNumber,
  isOneOf,
  isPositionPair,
  isRecord,
  isString,
} from '../guards';
import {
  CURRENT_STRENGTHS,
  ENTRY_TYPES,
  SEA_STATES,
  SITE_TYPES,
  TIMES_OF_DAY,
  WEATHERS,
} from '../model';
import { SUIT_TYPES, TANK_MATERIALS } from '../dives';
import type { DiveFormIds } from './convert';
import {
  DIVE_FORM_FIELDS,
  emptyDiveFormValues,
  type DiveFormField,
  type DiveFormValues,
} from './model';

export interface DiveDraft {
  values: DiveFormValues;
  /**
   * Ids the dive is saved with: a draft restored after a save whose end was lost must use the same
   * ones, or the retry would create a second dive and a second site.
   */
  ids: DiveFormIds;
  /** Epoch milliseconds of the save. */
  savedAt: number;
  origin?: DiveFormOrigin;
}

/**
 * Of an edited dive: the version the edit started from, and what the form held then. Resumed after
 * the dive has changed elsewhere, the edit must still be sent on that version, or it would
 * overwrite the change unseen; the values tell such a change from the diver's own save reaching the
 * server, which moves the version alone.
 */
export interface DiveFormOrigin {
  values: DiveFormValues;
  baseUpdatedAt: string;
}

/** Bumped when the draft changes shape: older drafts are then ignored. Same numbers as the web. */
const DRAFT_VERSION = 3;

/** A draft abandoned for longer is dropped (health data, ARCHITECTURE §9). */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 3_600_000;

const GASES = ['AIR', 'NITROX'] as const;

const isNullableString = isNullable(isString);

function isSiteDetails(value: unknown): value is NonNullable<DiveFormValues['site']['details']> {
  return (
    isRecord(value) &&
    isNullableString(value.locality) &&
    isNullableString(value.region) &&
    isNullableString(value.area) &&
    isPositionPair(value.latitude, value.longitude) &&
    isNullableOneOf(SITE_TYPES)(value.type)
  );
}

/** `details` is optional: a draft written before the proposals has none. */
function isSite(value: unknown): value is DiveFormValues['site'] {
  return (
    isRecord(value) &&
    isNullableString(value.id) &&
    isString(value.name) &&
    (value.details === undefined || isSiteDetails(value.details))
  );
}

function isTeamMember(value: unknown): value is DiveFormValues['team'][number] {
  return (
    isRecord(value) &&
    isString(value.key) &&
    isNullableString(value.id) &&
    isString(value.firstName) &&
    isString(value.lastName) &&
    isString(value.level) &&
    (value.linkedDiverId === undefined || isString(value.linkedDiverId))
  );
}

const STRING_FIELDS = [
  'date',
  'entryTime',
  'exitTime',
  'durationMin',
  'maxDepthM',
  'safetyStopDurationMin',
  'safetyStopDepthM',
  'o2Percent',
  'tankVolumeL',
  'startPressureBar',
  'endPressureBar',
  'suitThicknessMm',
  'weightKg',
  'diveCenter',
  'airTemperatureC',
  'surfaceTemperatureC',
  'bottomTemperatureC',
  'visibilityM',
  'notes',
] as const satisfies readonly (keyof DiveFormValues)[];

const BOOLEAN_FIELDS = [
  'safetyStop',
  'stopsOk',
  'decompression',
  'repetitive',
] as const satisfies readonly (keyof DiveFormValues)[];

/** Fields the guard checks one by one, its own way (below). */
type OtherField =
  | 'site'
  | 'team'
  | 'gas'
  | 'tankMaterial'
  | 'suitType'
  | 'entryType'
  | 'timeOfDay'
  | 'weather'
  | 'seaState'
  | 'currentStrength'
  | 'species';

// Compile-time check that the guard covers every field: a field added to `DiveFormValues` without
// its check here would let an older draft through with that field `undefined`.
type UncheckedField = Exclude<
  keyof DiveFormValues,
  (typeof STRING_FIELDS)[number] | (typeof BOOLEAN_FIELDS)[number] | OtherField
>;
const everyFieldChecked: UncheckedField extends never ? true : UncheckedField = true;
void everyFieldChecked;

function isDiveFormIds(value: unknown): value is DiveFormIds {
  return isRecord(value) && isString(value.eventId) && isString(value.newSiteId);
}

function isDiveFormValues(value: unknown): value is DiveFormValues {
  return (
    isRecord(value) &&
    STRING_FIELDS.every((field) => isString(value[field])) &&
    BOOLEAN_FIELDS.every((field) => isBoolean(value[field])) &&
    isSite(value.site) &&
    isArrayOf(isTeamMember)(value.team) &&
    isOneOf(value.gas, GASES) &&
    isNullableOneOf(TANK_MATERIALS)(value.tankMaterial) &&
    isNullableOneOf(SUIT_TYPES)(value.suitType) &&
    isNullableOneOf(ENTRY_TYPES)(value.entryType) &&
    isNullableOneOf(TIMES_OF_DAY)(value.timeOfDay) &&
    isNullableOneOf(WEATHERS)(value.weather) &&
    isNullableOneOf(SEA_STATES)(value.seaState) &&
    isNullableOneOf(CURRENT_STRENGTHS)(value.currentStrength) &&
    isArrayOf(isString)(value.species)
  );
}

function copyField<K extends DiveFormField>(
  target: DiveFormValues,
  source: DiveFormValues,
  field: K,
): void {
  target[field] = source[field];
}

/**
 * The form fields alone. The guard lets extra keys through: a draft written before the detailed
 * deco stops and the surface interval left the form (D-16, D-17) still holds `decoStops` and
 * `surfaceInterval`, which must not come back with the restored values.
 */
function knownFieldsOf(values: DiveFormValues): DiveFormValues {
  const known = emptyDiveFormValues();
  for (const field of DIVE_FORM_FIELDS) copyField(known, values, field);
  return known;
}

/** The draft as text, to store. */
export function serializeDiveDraft(draft: DiveDraft): string {
  return JSON.stringify({ version: DRAFT_VERSION, ...draft });
}

/** The draft of a stored text; `null` when it is unreadable, of another version or too old. */
export function parseDiveDraft(text: string, now: number): DiveDraft | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data) || data.version !== DRAFT_VERSION) return null;
  const { savedAt, values, ids, origin } = data;
  if (!isNumber(savedAt) || now - savedAt > DRAFT_MAX_AGE_MS) return null;
  if (!isDiveFormValues(values) || !isDiveFormIds(ids)) return null;
  const draft = { savedAt, values: knownFieldsOf(values), ids };
  if (origin === undefined) return draft;
  if (!isRecord(origin) || !isString(origin.baseUpdatedAt) || !isDiveFormValues(origin.values)) {
    return null;
  }
  const { baseUpdatedAt } = origin;
  return { ...draft, origin: { baseUpdatedAt, values: knownFieldsOf(origin.values) } };
}
