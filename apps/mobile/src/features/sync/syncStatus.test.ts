import {
  APP_OUTDATED,
  FINISH_ON_THE_WEB,
  spokenChanges,
  spokenTimeAgo,
  syncStatusOf,
} from './syncStatus';

const NOW = new Date('2026-12-28T12:00:00.000Z');
const PULLED = '2026-12-28T11:58:00.000000Z';
const idle = { isRunning: false, issue: null, lastPulledAt: PULLED };

describe('syncStatusOf', () => {
  it('says how long ago the log was synced', () => {
    expect(syncStatusOf(idle, NOW)).toMatchObject({
      tone: 'success',
      label: 'À jour',
      detail: 'il y a 2 min',
      spoken: 'À jour, il y a 2 minutes, voir le détail de la synchronisation',
      canRetry: false,
    });
  });

  it.each([
    [{ waiting: 1, blocked: 0 }, 'neutral', '1 en attente', undefined],
    [{ waiting: 3, blocked: 2 }, 'neutral', '3 en attente', '2 bloquées'],
    [{ waiting: 0, blocked: 1 }, 'warning', '1 bloquée', undefined],
  ])('is not « À jour » with changes to send (%j)', (changes, tone, label, blockedLabel) => {
    const status = syncStatusOf(idle, NOW, changes);
    expect(status).toMatchObject({
      tone,
      label,
      spoken: `${spokenChanges(changes)}, voir le détail de la synchronisation`,
    });
    expect(status?.blockedLabel).toBe(blockedLabel);
  });

  it.each([
    [{ waiting: 1, blocked: 0 }, 'Ta modification reste sur l’appareil.'],
    [{ waiting: 1, blocked: 2 }, 'Tes 3 modifications restent sur l’appareil.'],
  ])('says after a failure that nothing entered is lost (%j)', (changes, note) => {
    expect(syncStatusOf({ ...idle, issue: 'unreachable' }, NOW, changes)).toMatchObject({ note });
    // What to do about it comes first.
    expect(syncStatusOf({ ...idle, issue: 'client-outdated' }, NOW, changes)?.note).toBe(
      APP_OUTDATED,
    );
  });

  it('says nothing before the first cycle', () => {
    expect(syncStatusOf({ ...idle, lastPulledAt: null }, NOW)).toBeNull();
  });

  it('tells a full resync from an ordinary sync', () => {
    const running = { ...idle, isRunning: true };
    expect(syncStatusOf(running, NOW)).toMatchObject({ label: 'Synchronisation…', note: null });
    expect(syncStatusOf({ ...running, lastPulledAt: null }, NOW)).toMatchObject({
      label: 'Resynchronisation complète…',
      note: 'Plus longue que d’habitude. Tu peux lire ton carnet pendant ce temps.',
    });
  });

  it.each([
    ['unreachable', null, true],
    ['throttled', null, true],
    ['failed', null, true],
    ['finish-on-web', FINISH_ON_THE_WEB, true],
    ['client-outdated', APP_OUTDATED, false],
  ] as const)('is never « À jour » after a failure (%s)', (issue, note, canRetry) => {
    expect(syncStatusOf({ ...idle, issue }, NOW)).toMatchObject({
      tone: 'danger',
      label: 'Échec de la synchronisation',
      detail: null,
      note,
      canRetry,
    });
  });
});

it.each([
  ['il y a 1 min', 'il y a 1 minute'],
  ['il y a 5 h', 'il y a 5 heures'],
  ['hier', 'hier'],
  ['à l’instant', 'à l’instant'],
])('spells out the units of « %s »', (short, spoken) => {
  expect(spokenTimeAgo(short)).toBe(spoken);
});

it.each([
  [{ waiting: 0, blocked: 0 }, 'À jour'],
  [{ waiting: 1, blocked: 0 }, '1 modification en attente'],
  [{ waiting: 3, blocked: 2 }, '3 modifications en attente, 2 bloquées'],
  [{ waiting: 0, blocked: 2 }, '2 modifications bloquées'],
])('says the changes left to send (%j)', (changes, spoken) => {
  expect(spokenChanges(changes)).toBe(spoken);
});
