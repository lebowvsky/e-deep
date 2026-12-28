// DiveLog — display formatters (fr-FR). Keep all number/date formatting here.

/** 5063 → { hours: 84, minutes: 23 } */
export function splitMinutes(totalMinutes: number): { hours: number; minutes: number } {
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/** 5063 → "84 h 23 min" */
export function formatUnderwaterTime(totalMinutes: number): string {
  const { hours, minutes } = splitMinutes(totalMinutes);
  return `${hours} h ${minutes.toString().padStart(2, '0')} min`;
}

/** "2025-09-08T…" → "08 sept. 2025" */
export function formatDiveDate(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

/**
 * Calendar days between a dive and today: yesterday is 1, whatever the hour.
 *
 * The dive's day is the one written in its ISO date (the API sends the dive's local time with its
 * own offset, D-10), so a 23:30 dive stays on its day. Today is the device's calendar day.
 */
export function calendarDaysSince(iso: string, now: Date = new Date()): number {
  const [year = 1970, month = 1, day = 1] = iso.slice(0, 10).split('-').map(Number);
  const diveDay = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today - diveDay) / 86_400_000));
}

/** 0 → "Dernière plongée aujourd’hui." · 1 → "Dernière plongée hier." · 14 → "14 jours depuis ta dernière plongée." */
export function formatSinceLastDive(days: number): string {
  if (days === 0) return 'Dernière plongée aujourd’hui.';
  if (days === 1) return 'Dernière plongée hier.';
  return `${formatDayCount(days)} depuis ta dernière plongée.`;
}

/** ("Marine", "Rousseau") → "MR" · ("Marine", null) → "M" */
export function formatInitials(firstName: string, lastName: string | null): string {
  return `${firstName.charAt(0)}${lastName?.charAt(0) ?? ''}`.toUpperCase();
}

/** ("Marine", "Rousseau") → "Marine Rousseau" · ("Marine", null) → "Marine" */
export function formatFullName(firstName: string, lastName: string | null): string {
  return lastName ? `${firstName} ${lastName}` : firstName;
}

/** ("N2", "FFESSM") → "N2 · FFESSM" · ("N1", "OTHER") → "N1 · Autre" · (…, " ") → "N2 FFESSM" */
export function formatDiverLevel(level: string, federation: string, separator = ' · '): string {
  return `${level}${separator}${federation === 'OTHER' ? 'Autre' : federation}`;
}

const headerDate = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const clock = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const monthShort = new Intl.DateTimeFormat('fr-FR', { month: 'short' });

/** → "jeu. 22 avr." (uppercased by the overline style) */
export function formatHeaderDate(date: Date): string {
  return headerDate.format(date);
}

/** → "14:08" */
export function formatClock(date: Date): string {
  return clock.format(date);
}

/** Local offset → "UTC+2" (or "UTC" at offset 0). */
export function formatUtcOffset(date: Date): string {
  const minutes = -date.getTimezoneOffset();
  if (minutes === 0) return 'UTC';
  const sign = minutes > 0 ? '+' : '-';
  const hours = Math.floor(Math.abs(minutes) / 60);
  const rest = Math.abs(minutes) % 60;
  return `UTC${sign}${hours}${rest ? `:${rest.toString().padStart(2, '0')}` : ''}`;
}

/** "2025-09-08…" → "sept." */
export function formatMonthShort(iso: string): string {
  return monthShort.format(new Date(iso));
}

/** "2025-09" (calendar month, no time zone involved) → "sept" · "2026-05" → "mai" */
export function formatMonthLabel(yearMonth: string): string {
  const [year = '1970', month = '01'] = yearMonth.split('-');
  // Mid-month at noon UTC: the label never shifts to a neighbour month, whatever the time zone.
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, 15, 12));
  return monthShort.format(date).replace(/\.$/, '');
}

/** "août" → "A" (mobile chart axis) */
export function formatMonthInitial(month: string): string {
  return month
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .charAt(0)
    .toUpperCase();
}

/** 1 → "1 jour" · 14 → "14 jours" */
export function formatDayCount(days: number): string {
  return `${days} ${days > 1 ? 'jours' : 'jour'}`;
}

/** ("Lucas", "Bernard") → "L. Bernard" */
export function formatShortName(firstName: string, lastName: string): string {
  return `${firstName.charAt(0)}. ${lastName}`;
}

/** ["A", "B", "C"] → "A, B & C" */
export function formatNameList(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} & ${names.at(-1) ?? ''}`;
}

const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short' });

/** "2025-09-08T…" → "08 sept." (no year, phone layout) */
export function formatDayMonth(iso: string): string {
  return dayMonth.format(new Date(iso));
}

/** Count of a badge: 3 → "3" · 120 → "99+" */
export function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/** 1 → "1 plongée" · 24 → "24 plongées" */
export function formatDiveCount(count: number): string {
  return `${count} ${count > 1 ? 'plongées' : 'plongée'}`;
}

// ── Dive log ─────────────────────────────────────────────────────────────────────────────────
// A dive date is the local time of the dive with its own offset (« 2026-04-08T10:30:00+02:00 »).
// Its calendar day is the one written in the string, whatever the device time zone (D-10).

/** "2026-04-08T…" → that calendar day at noon UTC, safe to format in any time zone. */
function calendarDay(iso: string): Date {
  const [year = 1970, month = 1, day = 1] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

const diveDayMonth = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  timeZone: 'UTC',
});
const weekdayShort = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const oneDecimal = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** "2026-04-08T10:30:00+02:00" → "08 avr." (the dive's own calendar day) */
export function formatDiveDayMonth(iso: string): string {
  return diveDayMonth.format(calendarDay(iso));
}

const diveDayMonthYear = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "2026-04-08T10:30:00+02:00" → "08 avr. 2026" (the dive's own calendar day) */
export function formatDiveDayMonthYear(iso: string): string {
  return diveDayMonthYear.format(calendarDay(iso));
}

/** "2026-04-08T10:30:00+02:00" → "mer." */
export function formatWeekdayShort(iso: string): string {
  return weekdayShort.format(calendarDay(iso));
}

const diveWeekday = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const diveSpokenDay = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** "2026-04-09T10:30:00+02:00" → "jeu. 9 avr." (the dive's own calendar day) */
export function formatDiveWeekday(iso: string): string {
  return diveWeekday.format(calendarDay(iso));
}

/** "2026-04-09T10:30:00+02:00" → "jeudi 9 avril", for the screen readers */
export function spokenDiveDay(iso: string): string {
  return diveSpokenDay.format(calendarDay(iso));
}

/** "2026-04" → "avril 2026" */
export function formatMonthYear(yearMonth: string): string {
  return monthYear.format(calendarDay(`${yearMonth}-15`));
}

/** An instant, on the device's calendar: "2026-03-14T09:00:00.000Z" → "mars 2026" */
export function formatInstantMonthYear(iso: string): string {
  const date = new Date(iso);
  return formatMonthYear(`${date.getFullYear()}-${twoDigitMonth(date)}`);
}

const twoDigitMonth = (date: Date) => String(date.getMonth() + 1).padStart(2, '0');

/**
 * Calendar days since an instant, on the device's calendar: "aujourd’hui" · "hier" ·
 * "il y a 3 jours" (a request sent at 23:50 is « hier » at 00:10).
 */
export function formatDaysAgo(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const then = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.max(0, Math.round((today - then) / 86_400_000));
  if (days === 0) return 'aujourd’hui';
  if (days === 1) return 'hier';
  return `il y a ${formatDayCount(days)}`;
}

/**
 * An instant, on the device's calendar: « à l’instant » · « il y a 5 min » · « il y a 2 h » (same
 * day) · « hier » · « il y a 3 jours ».
 */
export function formatTimeAgo(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${minutes} min`;
  const then = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.max(0, Math.round((today - then) / 86_400_000));
  if (days === 0) return `il y a ${Math.floor(minutes / 60)} h`;
  if (days === 1) return 'hier';
  return `il y a ${formatDayCount(days)}`;
}

/** The others of a dive team, then the diver: ["Lucas Bernard", "Thao Nguyen"] → "Lucas Bernard, Thao Nguyen et toi" */
export function formatTeamWithYou(names: readonly string[]): string {
  return names.length === 0 ? 'toi' : `${names.join(', ')} et toi`;
}

/** "avril 2026" → "Avril 2026" */
export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** 5063 → "84 h 23" · 44 → "0 h 44" */
export function formatHoursMinutes(totalMinutes: number): string {
  const { hours, minutes } = splitMinutes(totalMinutes);
  return `${hours} h ${minutes.toString().padStart(2, '0')}`;
}

/** 24.598 → "24,6" */
export function formatOneDecimal(value: number): string {
  return oneDecimal.format(value);
}

const upToOneDecimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** A measure as entered: 17.5 → "17,5" · 16 → "16" · 1200 → "1 200" (no forced decimal). */
export function formatMeasure(value: number): string {
  return upToOneDecimal.format(value);
}

/** 1 → "1 plongeur différent" · 14 → "14 plongeurs différents" */
export function formatDiverCount(count: number): string {
  return count > 1 ? `${count} plongeurs différents` : `${count} plongeur différent`;
}

// ── Times of a dive, in the dive's own local time (D-10) ──────────────────────────────────────
// The API sends the start instant with the offset of the place (`utcOffsetMinutes`). Shifting the
// instant by that offset and formatting it in UTC gives the wall clock of the dive site, whatever
// the device time zone: a dive at 14:20 in Calvi reads 14:20 everywhere.

const diveLongDate = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const diveDayLongMonth = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const diveClock = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

/** The dive-site wall clock, `minutesLater` after the start, as a Date read in UTC. */
function siteWallClock(iso: string, utcOffsetMinutes: number, minutesLater = 0): Date {
  return new Date(Date.parse(iso) + (utcOffsetMinutes + minutesLater) * 60_000);
}

/** ("2026-04-08T12:20:00Z", 120) → "mer. 08 avr. 2026" */
export function formatDiveLongDate(iso: string, utcOffsetMinutes: number): string {
  return diveLongDate.format(siteWallClock(iso, utcOffsetMinutes));
}

/** ("2026-04-11T07:40:00Z", 120) → "11 avril" */
export function formatDiveDayLongMonth(iso: string, utcOffsetMinutes: number): string {
  return diveDayLongMonth.format(siteWallClock(iso, utcOffsetMinutes));
}

/** Immersion: ("2026-04-08T12:20:00Z", 120) → "14:20" */
export function formatImmersionTime(iso: string, utcOffsetMinutes: number): string {
  return diveClock.format(siteWallClock(iso, utcOffsetMinutes));
}

/** Surfacing, start + duration: ("2026-04-08T12:20:00Z", 120, 38) → "14:58" */
export function formatExitTime(iso: string, utcOffsetMinutes: number, durationMin: number): string {
  return diveClock.format(siteWallClock(iso, utcOffsetMinutes, durationMin));
}

// ── Dive form ────────────────────────────────────────────────────────────────────────────────

const twoDigits = (value: number) => value.toString().padStart(2, '0');

/** Minutes since midnight → value of a native time input: 605 → "10:05" · 0 → "00:00" */
export function formatClockValue(minutesOfDay: number): string {
  return `${twoDigits(Math.floor(minutesOfDay / 60))}:${twoDigits(minutesOfDay % 60)}`;
}

/** Surface interval (h:mm): 90 → "1:30" · 605 → "10:05" */
export function formatInterval(totalMinutes: number): string {
  const { hours, minutes } = splitMinutes(totalMinutes);
  return `${hours}:${twoDigits(minutes)}`;
}

/** 1 → "1 espèce" · 5 → "5 espèces" */
export function formatSpeciesCount(count: number): string {
  return `${count} ${count > 1 ? 'espèces' : 'espèce'}`;
}

/** Number as written back into a number field: 12.5 → "12,5" · 200 → "200" (no grouping). */
export function formatNumberInputValue(value: number): string {
  return String(value).replace('.', ',');
}

const wholeNumber = new Intl.NumberFormat('fr-FR');

/** Counter of a long text: 2048 → "2 048 caractères" · 1 → "1 caractère" */
export function formatCharacterCount(count: number): string {
  return `${wholeNumber.format(count)} ${count > 1 ? 'caractères' : 'caractère'}`;
}

/**
 * « Calvi · Corse »: the parts entered, from the most local, joined; `null` when none is (a site
 * created by its name alone).
 */
export function placeLabel(...parts: readonly (string | null)[]): string | null {
  const entered = parts.filter((part) => part !== null);
  return entered.length === 0 ? null : entered.join(' · ');
}

/** Countdown on a button: « 2:05 », « 0:09 ». */
export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

const longDate = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** An instant, on the device's calendar: "2026-11-20T09:00:00.000Z" → "20 novembre 2026" */
export function formatLongDate(iso: string): string {
  return longDate.format(new Date(iso));
}
