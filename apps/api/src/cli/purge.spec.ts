import type { PurgeReport } from '../modules/dives/purge.service';
import { CliUsageError } from './cli-runtime';
import { formatPurgeReport, parsePurgeArguments, purgeCommand } from './purge';

const REPORT: PurgeReport = {
  participations: 3,
  events: 2,
  buddies: 1,
  sites: 0,
  sessions: 12,
  authEvents: 40,
};

const USAGE = new CliUsageError('Usage: purge (no argument)');

describe('parsePurgeArguments', () => {
  it('accepts no argument', () => {
    expect(() => parsePurgeArguments([])).not.toThrow();
  });

  it.each([[['--dry-run']], [['90']], [['', '']], [['--', 'x']]])(
    'refuses any argument (%j) with the static usage',
    (args: string[]) => {
      expect(() => parsePurgeArguments(args)).toThrow(USAGE);
    },
  );
});

describe('formatPurgeReport', () => {
  it('prints the counters only, on one line, in the order of the report', () => {
    expect(formatPurgeReport(REPORT)).toBe(
      'Purged: participations=3, events=2, buddies=1, sites=0, sessions=12, authEvents=40',
    );
  });
});

describe('purgeCommand', () => {
  it('runs one purge and answers its counters', async () => {
    const purge = jest.fn<Promise<PurgeReport>, []>().mockResolvedValue(REPORT);

    await expect(purgeCommand({ purge }, [])).resolves.toBe(formatPurgeReport(REPORT));
    expect(purge).toHaveBeenCalledTimes(1);
    // Never with a chosen instant: the purge is relative to the server's now.
    expect(purge).toHaveBeenCalledWith();
  });

  it('refuses an argument before purging anything', async () => {
    const purge = jest.fn<Promise<PurgeReport>, []>().mockResolvedValue(REPORT);

    await expect(purgeCommand({ purge }, ['--all'])).rejects.toThrow(USAGE);
    expect(purge).not.toHaveBeenCalled();
  });

  it('lets a failure of the purge through', async () => {
    const failure = new Error('connection lost');
    const purge = jest.fn<Promise<PurgeReport>, []>().mockRejectedValue(failure);

    await expect(purgeCommand({ purge }, [])).rejects.toBe(failure);
  });
});
