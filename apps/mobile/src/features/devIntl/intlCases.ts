// Development-only diagnostic (M0, plan fondations §8.4): what Hermes gives for the Intl, Unicode
// and runtime features the shared code relies on, next to what Node gives. Node's V8 carries the
// same ICU family as Chromium browsers, so `expected` is « the same as the web » there; Safari runs
// JavaScriptCore with the system ICU, so compare it by hand when a case differs. The expected values
// are checked under Node by `intlCases.test.ts`: never edit one by hand.
import { formatCoordinates, formatRecordDates, spokenCoordinates } from '@e-deep/client/dives';
import {
  findTextMatch,
  foldText,
  formatCharacterCount,
  formatDiveDayLongMonth,
  formatDiveDayMonth,
  formatDiveDayMonthYear,
  formatDiveLongDate,
  formatDiveWeekday,
  formatExitTime,
  formatImmersionTime,
  formatMeasure,
  formatMonthInitial,
  formatMonthLabel,
  formatMonthYear,
  formatOneDecimal,
  formatWeekdayShort,
  isSameText,
  matchesText,
  spokenDiveDay,
} from '@e-deep/client/format';
import { passwordLength, safeNext } from '@e-deep/client/session';

export interface IntlCase {
  readonly id: string;
  /** What is checked, as shown on the screen. */
  readonly label: string;
  /** Runs the check on this engine; the result is made readable by `reveal`. */
  readonly run: () => string;
  /** What Node (V8, ICU) gives; `null` when it depends on the device (time zone). */
  readonly expected: string | null;
}

export type IntlStatus = 'match' | 'mismatch' | 'info';

export interface IntlResult {
  readonly id: string;
  readonly label: string;
  readonly actual: string;
  readonly expected: string | null;
  readonly status: IntlStatus;
}

/**
 * Invisible differences made visible: any space other than U+0020 (narrow no-break space of the
 * French number format…) and any combining mark (NFD) is written as `<U+XXXX>`.
 */
export function reveal(text: string): string {
  return text.replace(/[^\S ]|\p{M}/gu, (char) => {
    const code = char.codePointAt(0) ?? 0;
    return `<U+${code.toString(16).toUpperCase().padStart(4, '0')}>`;
  });
}

const codePoints = (text: string) =>
  Array.from(text, (char) => (char.codePointAt(0) ?? 0).toString(16).padStart(4, '0')).join(' ');

/** A global of the runtime by name: ES2023 declares none of these and the DOM types are off. */
const runtimeGlobal = (name: string): unknown => Reflect.get(globalThis, name);

type Constructor = new (...args: readonly unknown[]) => object;
const isConstructor = (value: unknown): value is Constructor => typeof value === 'function';
const isFunction = (value: unknown): value is (...args: readonly unknown[]) => unknown =>
  typeof value === 'function';

/** `typeof` of a member of a global, or of the global itself: « function », « undefined »… */
function typeOfGlobal(name: string, member?: string): string {
  const value = runtimeGlobal(name);
  if (member === undefined) return typeof value;
  return value === undefined || value === null ? 'undefined' : typeof Reflect.get(value, member);
}

function structuredCloneDeep(): string {
  const clone = runtimeGlobal('structuredClone');
  if (!isFunction(clone)) return 'absent';
  const source = { list: [1, { depth: 18.5 }], at: new Date(0) };
  const copy = clone(source);
  if (typeof copy !== 'object' || copy === null) return 'not an object';
  const list: unknown = Reflect.get(copy, 'list');
  const at: unknown = Reflect.get(copy, 'at');
  const inner: unknown = Array.isArray(list) ? list[1] : undefined;
  return [copy !== source, inner !== source.list[1], at instanceof Date].join(' ');
}

function parseUrlParts(): string {
  const Url = runtimeGlobal('URL');
  if (!isConstructor(Url)) return 'absent';
  const url = new Url('/dives/42?sort=date#top', 'https://edeep-diving.com/api/');
  return ['origin', 'pathname', 'search', 'hash']
    .map((part) => String(Reflect.get(url, part)))
    .join(' | ');
}

function encodeUtf8(): string {
  const Encoder = runtimeGlobal('TextEncoder');
  if (!isConstructor(Encoder)) return 'absent';
  const encoder = new Encoder();
  const encode: unknown = Reflect.get(encoder, 'encode');
  if (!isFunction(encode)) return 'no encode';
  const bytes: unknown = Reflect.apply(encode, encoder, ['é€']);
  return bytes instanceof Uint8Array
    ? Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join(' ')
    : 'not bytes';
}

// Fixed inputs: a noon UTC instant reads the same calendar day in every time zone the cases use.
const NOON_UTC = new Date(Date.UTC(2026, 3, 8, 12, 0));
const LATE_UTC = new Date(Date.UTC(2026, 3, 8, 22, 30)); // already the 9th in Paris
const DIVE_START = '2026-04-08T12:20:00Z';
const DIVE_OFFSET_MINUTES = 120;
const NEXT_POLICY = { defaultNext: '/', refusedPages: ['/login'] } as const;

export const INTL_CASES: readonly IntlCase[] = [
  // Unicode normalization
  {
    id: 'normalize-nfkc',
    label: "'ﬁ①Ｅ²'.normalize('NFKC')",
    run: () => 'ﬁ①Ｅ²'.normalize('NFKC'),
    expected: 'fi1E2',
  },
  {
    id: 'normalize-nfd',
    label: "'Éa'.normalize('NFD'), points de code",
    run: () => codePoints('Éa'.normalize('NFD')),
    expected: '0045 0301 0061',
  },
  // Intl.DateTimeFormat
  {
    id: 'date-weekday-long-utc',
    label: "fr-FR { weekday: 'long', timeZone: 'UTC' }",
    run: () =>
      new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' }).format(NOON_UTC),
    expected: 'mercredi',
  },
  {
    id: 'date-month-short-utc',
    label: "fr-FR { month: 'short', timeZone: 'UTC' }",
    run: () =>
      new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' }).format(NOON_UTC),
    expected: 'avr.',
  },
  {
    id: 'date-month-long-utc',
    label: "fr-FR { day, month: 'long', year, timeZone: 'UTC' }",
    run: () =>
      new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(NOON_UTC),
    expected: '8 avril 2026',
  },
  {
    id: 'date-full-paris',
    label: "fr-FR { weekday, day, month: 'short', hour, minute, timeZone: 'Europe/Paris' }",
    run: () =>
      new Intl.DateTimeFormat('fr-FR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Europe/Paris',
      }).format(LATE_UTC),
    expected: 'jeu. 09 avr., 00:30',
  },
  {
    id: 'date-en-ca-key',
    label: "en-CA { year, month: '2-digit', day: '2-digit', timeZone: 'Europe/Paris' }",
    run: () =>
      new Intl.DateTimeFormat('en-CA', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        timeZone: 'Europe/Paris',
      }).format(LATE_UTC),
    expected: '2026-04-09',
  },
  // Intl.NumberFormat
  {
    id: 'number-fr-grouping',
    label: 'fr-FR { minimumFractionDigits: 1 }, 12345.5',
    run: () => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1 }).format(12345.5),
    expected: '12<U+202F>345,5',
  },
  {
    id: 'number-en-us-fraction',
    label: 'en-US { minimumFractionDigits: 3 }, 42.58',
    run: () => new Intl.NumberFormat('en-US', { minimumFractionDigits: 3 }).format(42.58),
    expected: '42.580',
  },
  // Collation
  {
    id: 'locale-compare-base',
    label: "'épave'.localeCompare('Epave', 'fr', { sensitivity: 'base' })",
    run: () => String('épave'.localeCompare('Epave', 'fr', { sensitivity: 'base' })),
    expected: '0',
  },
  {
    id: 'locale-compare-sort',
    label: "tri par localeCompare(…, 'fr')",
    run: () =>
      ['Zèbre', 'épave', 'Abri', 'éclair', 'Ecume']
        .sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }))
        .join(', '),
    expected: 'Abri, éclair, Ecume, épave, Zèbre',
  },
  // Device time zone: information only
  {
    id: 'timezone-offset',
    label: 'getTimezoneOffset() en janvier et en juillet (appareil)',
    run: () =>
      [Date.UTC(2026, 0, 15, 12), Date.UTC(2026, 6, 15, 12)]
        .map((time) => new Date(time).getTimezoneOffset())
        .join(' / '),
    expected: null,
  },
  {
    id: 'timezone-name',
    label: 'Fuseau de l’appareil (resolvedOptions)',
    run: () => new Intl.DateTimeFormat().resolvedOptions().timeZone,
    expected: null,
  },
  // Runtime globals
  {
    id: 'structured-clone',
    label: 'structuredClone : copie profonde, Date conservée',
    run: structuredCloneDeep,
    expected: 'true true true',
  },
  {
    id: 'abort-signal-timeout',
    label: 'typeof AbortSignal.timeout',
    run: () => typeOfGlobal('AbortSignal', 'timeout'),
    expected: 'function',
  },
  {
    id: 'url-parse',
    label: "new URL('/dives/42?sort=date#top', base)",
    run: parseUrlParts,
    expected: 'https://edeep-diving.com | /dives/42 | ?sort=date | #top',
  },
  {
    id: 'text-encoder',
    label: "TextEncoder.encode('é€')",
    run: encodeUtf8,
    expected: 'c3 a9 e2 82 ac',
  },
  {
    id: 'crypto-get-random-values',
    label: 'typeof crypto.getRandomValues (remplacé par expo-crypto)',
    run: () => typeOfGlobal('crypto', 'getRandomValues'),
    expected: null,
  },
  // @e-deep/client/session (parseUrl of platform.ts, NFKC)
  {
    id: 'safe-next-kept',
    label: "safeNext('/dives/42?sort=date#top') (parseUrl)",
    run: () => safeNext('/dives/42?sort=date#top', NEXT_POLICY),
    expected: '/dives/42?sort=date#top',
  },
  {
    id: 'safe-next-refused',
    label: "safeNext('/.//evil.example') (parseUrl)",
    run: () => safeNext('/.//evil.example', NEXT_POLICY),
    expected: '/',
  },
  {
    id: 'password-length',
    label: "passwordLength('ﬁﬁ①') (NFKC)",
    run: () => String(passwordLength('ﬁﬁ①')),
    expected: '5',
  },
  // @e-deep/client/format: dates of a dive
  {
    id: 'format-dive-day-month',
    label: "formatDiveDayMonth('2026-04-08T23:30:00-05:00')",
    run: () => formatDiveDayMonth('2026-04-08T23:30:00-05:00'),
    expected: '08 avr.',
  },
  {
    id: 'format-dive-day-month-year',
    label: "formatDiveDayMonthYear('2025-09-08T10:30:00+02:00')",
    run: () => formatDiveDayMonthYear('2025-09-08T10:30:00+02:00'),
    expected: '08 sept. 2025',
  },
  {
    id: 'format-weekday-short',
    label: "formatWeekdayShort('2026-04-08T10:30:00+02:00')",
    run: () => formatWeekdayShort('2026-04-08T10:30:00+02:00'),
    expected: 'mer.',
  },
  {
    id: 'format-dive-weekday',
    label: "formatDiveWeekday('2026-04-09T10:30:00+02:00')",
    run: () => formatDiveWeekday('2026-04-09T10:30:00+02:00'),
    expected: 'jeu. 9 avr.',
  },
  {
    id: 'spoken-dive-day',
    label: "spokenDiveDay('2026-04-09T10:30:00+02:00')",
    run: () => spokenDiveDay('2026-04-09T10:30:00+02:00'),
    expected: 'jeudi 9 avril',
  },
  {
    id: 'format-month-year',
    label: "formatMonthYear('2026-02')",
    run: () => formatMonthYear('2026-02'),
    expected: 'février 2026',
  },
  {
    id: 'format-month-label',
    label: "formatMonthLabel('2025-07') · ('2026-05')",
    run: () => `${formatMonthLabel('2025-07')} · ${formatMonthLabel('2026-05')}`,
    expected: 'juil · mai',
  },
  {
    id: 'format-month-initial',
    label: "formatMonthInitial('août') (NFD)",
    run: () => formatMonthInitial('août'),
    expected: 'A',
  },
  {
    id: 'format-dive-long-date',
    label: `formatDiveLongDate('${DIVE_START}', ${DIVE_OFFSET_MINUTES})`,
    run: () => formatDiveLongDate(DIVE_START, DIVE_OFFSET_MINUTES),
    expected: 'mer. 08 avr. 2026',
  },
  {
    id: 'format-dive-day-long-month',
    label: `formatDiveDayLongMonth('${DIVE_START}', ${DIVE_OFFSET_MINUTES})`,
    run: () => formatDiveDayLongMonth(DIVE_START, DIVE_OFFSET_MINUTES),
    expected: '8 avril',
  },
  {
    id: 'format-immersion-exit',
    label: `formatImmersionTime / formatExitTime(…, ${DIVE_OFFSET_MINUTES}, 38)`,
    run: () =>
      `${formatImmersionTime(DIVE_START, DIVE_OFFSET_MINUTES)} → ${formatExitTime(DIVE_START, DIVE_OFFSET_MINUTES, 38)}`,
    expected: '14:20 → 14:58',
  },
  {
    id: 'format-record-dates-paris',
    label: "formatRecordDates(…, 'Europe/Paris')",
    run: () => {
      const dates = formatRecordDates(
        '2025-12-31T23:30:00Z',
        '2026-04-08T22:30:00Z',
        'Europe/Paris',
      );
      return `${dates.created} · ${dates.modified ?? '—'}`;
    },
    expected: '01 janv. 2026 · 09 avr.',
  },
  {
    id: 'format-record-dates-device',
    label: 'formatRecordDates(…) dans le fuseau de l’appareil',
    run: () => {
      const dates = formatRecordDates('2025-12-31T23:30:00Z', '2026-04-08T22:30:00Z');
      return `${dates.created} · ${dates.modified ?? '—'}`;
    },
    expected: null,
  },
  // @e-deep/client/format: numbers
  {
    id: 'format-one-decimal',
    label: 'formatOneDecimal(24.598)',
    run: () => formatOneDecimal(24.598),
    expected: '24,6',
  },
  {
    id: 'format-measure',
    label: 'formatMeasure(17.5) · (1200)',
    run: () => `${formatMeasure(17.5)} · ${formatMeasure(1200)}`,
    expected: '17,5 · 1<U+202F>200',
  },
  {
    id: 'format-character-count',
    label: 'formatCharacterCount(2048)',
    run: () => formatCharacterCount(2048),
    expected: '2<U+202F>048 caractères',
  },
  // @e-deep/client/dives: coordinates
  {
    id: 'format-coordinates',
    label: 'formatCoordinates(42.58, 8.725) · (-8.1, -34.9)',
    run: () => `${formatCoordinates(42.58, 8.725)} · ${formatCoordinates(-8.1, -34.9)}`,
    expected: '42.580° N · 8.725° E · 8.100° S · 34.900° W',
  },
  {
    id: 'spoken-coordinates',
    label: 'spokenCoordinates(42.58, 8.725)',
    run: () => spokenCoordinates(42.58, 8.725),
    expected: 'Latitude 42,580 nord, longitude 8,725 est',
  },
  // @e-deep/client/format: text matching (NFD)
  {
    id: 'fold-text',
    label: "foldText('Épave du Grand Congloué')",
    run: () => foldText('Épave du Grand Congloué'),
    expected: 'epave du grand congloue',
  },
  {
    id: 'matches-text',
    label: "matchesText(foldText('Révellata'), 'REVEL')",
    run: () => String(matchesText(foldText('Révellata'), 'REVEL')),
    expected: 'true',
  },
  {
    id: 'find-text-match',
    label: "findTextMatch('Pointe de la Révellata', 'revel')",
    run: () => {
      const match = findTextMatch('Pointe de la Révellata', 'revel');
      return match === null ? 'null' : `${match.start}–${match.end}`;
    },
    expected: '13–18',
  },
  {
    id: 'is-same-text',
    label: "isSameText(' Épave ', 'epave')",
    run: () => String(isSameText(' Épave ', 'epave')),
    expected: 'true',
  },
];

/** Runs a case on this engine. A thrown error is a result too: the feature is missing or broken. */
export function evaluateCase(intlCase: IntlCase): IntlResult {
  let actual: string;
  try {
    actual = reveal(intlCase.run());
  } catch (error) {
    actual = `Erreur : ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
  }
  const { id, label, expected } = intlCase;
  const status: IntlStatus =
    expected === null ? 'info' : actual === expected ? 'match' : 'mismatch';
  return { id, label, actual, expected, status };
}
