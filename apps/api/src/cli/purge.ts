/**
 * `pnpm --filter api run purge` (D55): runs `PurgeService` once, across all divers, then prints the
 * counters of what it deleted, nothing else (no id, no date of a row: ARCHITECTURE §9). No input,
 * no terminal needed: in production a systemd timer runs it daily in the api container
 * (`deploy/purge/`, `node dist/cli/purge.js`), with the environment compose gives the container.
 * Exits non-zero on failure, printing the error class name only (or a variable name).
 */
// First: the environment schema converts by the decorators' type metadata, which needs it loaded
// (the other commands get it from `typeorm`, imported before their environment).
import 'reflect-metadata';
import { loadScriptEnvironment } from '../database/load-database-environment';
import { PurgeEnvironment } from '../config/environment';
import { PurgeService, type PurgeReport } from '../modules/dives/purge.service';
import { CliUsageError, commandArguments, openCliDataSource, runCli } from './cli-runtime';

const USAGE = 'Usage: purge (no argument)';

/** @throws {CliUsageError} for any argument. */
export function parsePurgeArguments(args: readonly string[]): void {
  if (args.length > 0) {
    throw new CliUsageError(USAGE);
  }
}

/** The counters of a purge, on one line. */
export function formatPurgeReport(report: PurgeReport): string {
  const counters = Object.entries(report).map(([name, count]) => `${name}=${String(count)}`);
  return `Purged: ${counters.join(', ')}`;
}

/** The command itself, without database setup (see `main`). */
export async function purgeCommand(
  purge: Pick<PurgeService, 'purge'>,
  args: readonly string[],
): Promise<string> {
  parsePurgeArguments(args);
  return formatPurgeReport(await purge.purge());
}

async function main(): Promise<string> {
  const args = commandArguments();
  // Before connecting: a wrong call touches nothing.
  parsePurgeArguments(args);
  // The `.env` of `apps/api` when present (dev); otherwise the real environment (the container).
  const environment = loadScriptEnvironment(PurgeEnvironment);
  const dataSource = await openCliDataSource(environment);
  try {
    const purge = new PurgeService(dataSource, {
      purgeHorizonDays: environment.SYNC_PURGE_HORIZON_DAYS,
    });
    return await purgeCommand(purge, args);
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  runCli(main);
}
