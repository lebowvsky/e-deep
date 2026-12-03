import { describe, expect, it } from 'vitest';
import {
  calendarDaysSince,
  formatDaysAgo,
  formatInstantMonthYear,
  formatCharacterCount,
  formatCountdown,
  formatRetryDelay,
  formatClockValue,
  formatInterval,
  formatNumberInputValue,
  formatSpeciesCount,
  formatDayCount,
  formatDiveCount,
  formatDiveDate,
  formatDiverLevel,
  formatHeaderDate,
  formatFullName,
  formatInitials,
  formatMeasure,
  placeLabel,
  formatDiveDayMonthYear,
  formatMonthInitial,
  formatMonthLabel,
  formatMonthShort,
  formatNameList,
  formatShortName,
  formatSinceLastDive,
  formatUnderwaterTime,
  formatUtcOffset,
  splitMinutes,
  formatLongDate,
} from './format';

describe('format', () => {
  it('splits minutes into hours and minutes', () => {
    expect(splitMinutes(5063)).toEqual({ hours: 84, minutes: 23 });
  });

  it('formats underwater time with zero-padded minutes', () => {
    expect(formatUnderwaterTime(5063)).toBe('84 h 23 min');
    expect(formatUnderwaterTime(65)).toBe('1 h 05 min');
  });

  it('formats a dive date in French', () => {
    expect(formatDiveDate('2025-09-08T10:00:00Z')).toBe('08 sept. 2025');
  });

  it('counts calendar days since a dive, in the local day of the dive', () => {
    // Yesterday 16:00, now 12:12: less than 24 h, but one calendar day.
    expect(calendarDaysSince('2026-11-07T16:00:00+01:00', new Date(2026, 10, 8, 12, 12))).toBe(1);
    expect(calendarDaysSince('2026-11-08T09:00:00+01:00', new Date(2026, 10, 8, 23, 0))).toBe(0);
    // 23:30 local on the 7th (22:30 UTC): still the 7th.
    expect(calendarDaysSince('2026-11-07T23:30:00+01:00', new Date(2026, 10, 8, 0, 30))).toBe(1);
    expect(calendarDaysSince('2025-09-08T14:20:00Z', new Date(2025, 8, 22, 15))).toBe(14);
    // A date in the future (clock skew) never gives a negative count.
    expect(calendarDaysSince('2026-11-09T08:00:00+01:00', new Date(2026, 10, 8, 12))).toBe(0);
  });

  it('phrases the time since the last dive', () => {
    expect(formatSinceLastDive(0)).toBe('Dernière plongée aujourd’hui.');
    expect(formatSinceLastDive(1)).toBe('Dernière plongée hier.');
    expect(formatSinceLastDive(14)).toBe('14 jours depuis ta dernière plongée.');
  });

  it('builds initials', () => {
    expect(formatInitials('Marine', 'Rousseau')).toBe('MR');
    expect(formatInitials('élise', 'marchand')).toBe('ÉM');
    expect(formatInitials('marine', null)).toBe('M');
  });

  it('builds the full name, the first name alone without last name', () => {
    expect(formatFullName('Marine', 'Rousseau')).toBe('Marine Rousseau');
    expect(formatFullName('Marine', null)).toBe('Marine');
  });

  it('formats the diver level with the federation', () => {
    expect(formatDiverLevel('N2', 'FFESSM')).toBe('N2 · FFESSM');
    expect(formatDiverLevel('N1', 'OTHER')).toBe('N1 · Autre');
  });

  it('formats header date, month and initials in French', () => {
    expect(formatHeaderDate(new Date(2026, 3, 23, 14, 8))).toBe('jeu. 23 avr.');
    expect(formatMonthShort('2025-09-08T12:00:00Z')).toBe('sept.');
  });

  it('labels calendar months (no abbreviation dot) and their initials', () => {
    expect(formatMonthLabel('2025-09')).toBe('sept');
    expect(formatMonthLabel('2026-05')).toBe('mai');
    expect(formatMonthLabel('2026-02')).toBe('févr');
    expect(formatMonthLabel('2026-12')).toBe('déc');
    expect(formatMonthInitial('août')).toBe('A');
    expect(formatMonthInitial('janv')).toBe('J');
  });

  it('formats the local UTC offset', () => {
    const at = (offsetMinutes: number) =>
      ({ getTimezoneOffset: () => offsetMinutes }) as unknown as Date;
    expect(formatUtcOffset(at(-120))).toBe('UTC+2');
    expect(formatUtcOffset(at(0))).toBe('UTC');
    expect(formatUtcOffset(at(210))).toBe('UTC-3:30');
  });

  it('formats counts and names', () => {
    expect(formatDayCount(1)).toBe('1 jour');
    expect(formatDayCount(14)).toBe('14 jours');
    expect(formatDiveCount(1)).toBe('1 plongée');
    expect(formatDiveCount(24)).toBe('24 plongées');
    expect(formatShortName('Lucas', 'Bernard')).toBe('L. Bernard');
    expect(formatNameList(['L. Bernard', 'T. Nguyen'])).toBe('L. Bernard & T. Nguyen');
    expect(formatNameList(['A', 'B', 'C'])).toBe('A, B & C');
    expect(formatNameList(['A'])).toBe('A');
  });
});

describe('formatMeasure', () => {
  it('writes a measure as entered, in French, without forcing a decimal', () => {
    expect(formatMeasure(16)).toBe('16');
    expect(formatMeasure(17.5)).toBe('17,5');
    expect(formatMeasure(0)).toBe('0');
  });
});

describe('dive form', () => {
  it('formats the values of the form', () => {
    expect(formatClockValue(605)).toBe('10:05');
    expect(formatClockValue(0)).toBe('00:00');
    expect(formatInterval(90)).toBe('1:30');
    expect(formatInterval(605)).toBe('10:05');
    expect(formatSpeciesCount(1)).toBe('1 espèce');
    expect(formatSpeciesCount(5)).toBe('5 espèces');
    expect(formatNumberInputValue(12.5)).toBe('12,5');
    expect(formatNumberInputValue(-2)).toBe('-2');
    expect(formatNumberInputValue(1200)).toBe('1200');
    // Intl groups with a narrow no-break space.
    expect(formatCharacterCount(2048)).toBe('2\u202f048 caractères');
    expect(formatCharacterCount(1)).toBe('1 caractère');
  });
});

describe('placeLabel', () => {
  it('joins the parts of a place that were entered, or gives none', () => {
    expect(placeLabel('Calvi · Corse', 'Méditerranée')).toBe('Calvi · Corse · Méditerranée');
    expect(placeLabel('Calvi · Corse', null)).toBe('Calvi · Corse');
    expect(placeLabel('Calvi', null)).toBe('Calvi');
    expect(placeLabel(null, 'Corse')).toBe('Corse');
    expect(placeLabel(null, null)).toBeNull();
  });
});

describe('formatDiveDayMonthYear', () => {
  it('reads the calendar day of the dive, whatever the device time zone', () => {
    expect(formatDiveDayMonthYear('2026-04-08T23:30:00+02:00')).toBe('08 avr. 2026');
  });
});

describe('formatRetryDelay', () => {
  it('rounds the wait up to the minute, in seconds under a minute', () => {
    expect(formatRetryDelay(45)).toBe('45 s');
    expect(formatRetryDelay(60)).toBe('1 min');
    expect(formatRetryDelay(61)).toBe('2 min');
  });
});

describe('formatCountdown', () => {
  it('shows minutes and two-digit seconds', () => {
    expect(formatCountdown(125)).toBe('2:05');
    expect(formatCountdown(9)).toBe('0:09');
  });
});

describe('formatLongDate', () => {
  it('writes the day, the month in full and the year', () => {
    expect(formatLongDate('2026-11-20T12:00:00.000Z')).toBe('20 novembre 2026');
  });
});

describe('formatDaysAgo', () => {
  // Local times: the days are those of the device's calendar.
  const now = new Date(2026, 11, 3, 0, 10);

  it('says today, yesterday, then a count of days', () => {
    expect(formatDaysAgo(new Date(2026, 11, 3, 0, 1).toISOString(), now)).toBe('aujourd’hui');
    expect(formatDaysAgo(new Date(2026, 11, 2, 23, 50).toISOString(), now)).toBe('hier');
    expect(formatDaysAgo(new Date(2026, 11, 1, 9, 0).toISOString(), now)).toBe('il y a 2 jours');
  });

  it('never says a date in the future is to come', () => {
    expect(formatDaysAgo(new Date(2026, 11, 4).toISOString(), now)).toBe('aujourd’hui');
  });
});

describe('formatInstantMonthYear', () => {
  it('gives the month of the instant on the device', () => {
    expect(formatInstantMonthYear(new Date(2026, 2, 14, 10).toISOString())).toBe('mars 2026');
  });
});
