// The rows of the log's list: a header per month, then its dives.
import {
  groupByMonth,
  type DivesSummary,
  type LoggedDive,
  type MonthTotal,
} from '@e-deep/client/dives';

export type LogbookRow =
  | { kind: 'month'; key: string; month: string; total: MonthTotal }
  | { kind: 'dive'; key: string; dive: LoggedDive; isDeepest: boolean };

/** `dives` in date order. The deepest dive is that of the whole selection, ties included. */
export function toLogbookRows(
  dives: readonly LoggedDive[],
  { byMonth, maxDepthM }: DivesSummary,
): LogbookRow[] {
  return groupByMonth(dives, byMonth).flatMap(({ month, total, dives: monthDives }) => [
    { kind: 'month', key: month, month, total } as const,
    ...monthDives.map(
      (dive) =>
        ({ kind: 'dive', key: dive.id, dive, isDeepest: dive.depthMaxM === maxDepthM }) as const,
    ),
  ]);
}
