// The numbers of the dive form: how each is typed, written and said.
import { DIVE_FORM_FIELDS, type DiveFormField } from '@e-deep/client/dive-form';
import type { NumberInputFormat } from '@e-deep/client/format';

export interface NumberSpec extends NumberInputFormat {
  unit: { short: string; spoken: string };
}

const units = {
  minutes: { short: 'min', spoken: 'minutes' },
  metres: { short: 'm', spoken: 'mètres' },
  bars: { short: 'bar', spoken: 'bars' },
  degrees: { short: '°C', spoken: 'degrés' },
} as const;
const whole = { decimal: false, signed: false } as const;
const decimal = { decimal: true, signed: false } as const;
const temperature = { decimal: true, signed: true, unit: units.degrees } as const;

export const NUMBER_FIELDS = {
  durationMin: { ...whole, unit: units.minutes },
  maxDepthM: { ...decimal, unit: units.metres },
  safetyStopDurationMin: { ...whole, unit: units.minutes },
  safetyStopDepthM: { ...decimal, unit: units.metres },
  o2Percent: { ...whole, unit: { short: '%', spoken: 'pour cent' } },
  tankVolumeL: { ...whole, unit: { short: 'L', spoken: 'litres' } },
  startPressureBar: { ...whole, unit: units.bars },
  endPressureBar: { ...whole, unit: units.bars },
  suitThicknessMm: { ...decimal, unit: { short: 'mm', spoken: 'millimètres' } },
  weightKg: { ...decimal, unit: { short: 'kg', spoken: 'kilos' } },
  airTemperatureC: temperature,
  surfaceTemperatureC: temperature,
  bottomTemperatureC: temperature,
  visibilityM: { ...decimal, unit: units.metres },
} as const satisfies Partial<Record<DiveFormField, NumberSpec>>;

export type NumberField = keyof typeof NUMBER_FIELDS;
export type TextField = 'diveCenter' | 'notes' | 'species';
/** The fields typed on the keyboard. */
export type TypedField = NumberField | TextField;

export const isNumberField = (field: DiveFormField): field is NumberField => field in NUMBER_FIELDS;

const isTypedField = (field: DiveFormField): field is TypedField =>
  isNumberField(field) || field === 'diveCenter' || field === 'notes' || field === 'species';

/** In the order of the form: « Précédent » and « Suivant ». */
export const TYPED_FIELDS: readonly TypedField[] = DIVE_FORM_FIELDS.filter(isTypedField);

/** « 5 » ↔ « -5 »: the number pad of iOS has no minus sign. */
export const switchSign = (value: string): string =>
  value.startsWith('-') ? value.slice(1) : `-${value}`;
