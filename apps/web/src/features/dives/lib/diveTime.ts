// Dive detail — dates and times of a dive. The dive's own local time (D-10) is formatted in
// `@/shared/lib/format` (the proposals read it too); the technical instants below are the detail's.
export { formatDiveLongDate, formatExitTime, formatImmersionTime } from '@/shared/lib/format';

// ── Technical instants (creation, latest change) ─────────────────────────────────────────────
// Not a time of the dive: they are read in the device time zone, not the dive's offset.

/** `timeZone`: the device one by default (a fixed one in tests). */
function dayFormats(timeZone: string | undefined) {
  return {
    day: new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone,
    }),
    dayMonth: new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', timeZone }),
    key: new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone,
    }),
  };
}

const deviceDayFormats = dayFormats(undefined);

export interface RecordDates {
  /** « 08 avr. 2026 » */
  created: string;
  /** « 09 avr. » (the year only when it differs), `null` when changed on the creation day. */
  modified: string | null;
}

/** « Créée le 08 avr. 2026 · modifiée le 09 avr. »: the days of both instants, in the device zone. */
export function formatRecordDates(
  createdAt: string,
  updatedAt: string,
  timeZone?: string,
): RecordDates {
  const formats = timeZone === undefined ? deviceDayFormats : dayFormats(timeZone);
  const created = new Date(createdAt);
  const updated = new Date(updatedAt);
  const createdDay = formats.key.format(created);
  const updatedDay = formats.key.format(updated);
  const sameYear = createdDay.slice(0, 4) === updatedDay.slice(0, 4);
  return {
    created: formats.day.format(created),
    modified:
      updatedDay === createdDay
        ? null
        : (sameYear ? formats.dayMonth : formats.day).format(updated),
  };
}
