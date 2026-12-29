// The dates of the system pickers ↔ the texts of the form (`2026-04-09`, `10:05`).
import { parseClock, parseDay, toDayValue } from '@e-deep/client/dive-form';
import { formatClockValue } from '@e-deep/client/format';

export type MomentField = 'date' | 'entryTime' | 'exitTime';

/** Where the wheel starts when there is nothing to start from. */
const DEFAULT_MINUTES = 10 * 60;

/** A clock on a day without a time change anywhere: every hour exists on it. */
const clockDate = (minutes: number) =>
  new Date(2026, 0, 15, Math.floor(minutes / 60), minutes % 60);

/** Noon: the same day whatever the offset does. */
function dayDate(day: string): Date | null {
  const parts = parseDay(day);
  return parts === null ? null : new Date(parts[0], parts[1] - 1, parts[2], 12);
}

/** What the picker of `field` opens on; an exit still empty starts from the immersion. */
export function toPickerDate(field: MomentField, values: Record<MomentField, string>): Date {
  if (field === 'date') return dayDate(values.date) ?? new Date();
  const minutes =
    parseClock(values[field]) ?? (field === 'exitTime' ? parseClock(values.entryTime) : null);
  return clockDate(minutes ?? DEFAULT_MINUTES);
}

export const fromPickerDate = (field: MomentField, picked: Date): string =>
  field === 'date'
    ? toDayValue(picked)
    : formatClockValue(picked.getHours() * 60 + picked.getMinutes());
