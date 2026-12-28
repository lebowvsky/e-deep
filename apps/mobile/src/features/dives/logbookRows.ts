// The rows of the log's list: a header per month, then its dives; the dives alone when they are not in
// date order.
import {
  groupByMonth,
  isGroupedByMonth,
  type DivesSort,
  type DivesSummary,
  type LoggedDive,
  type MonthTotal,
} from '@e-deep/client/dives';

export type LogbookRow =
  | { kind: 'month'; key: string; month: string; total: MonthTotal }
  | { kind: 'dive'; key: string; dive: LoggedDive; isDeepest: boolean };

interface LogbookSelection {
  /** The dives shown, sorted by `sort`. */
  dives: readonly LoggedDive[];
  sort: DivesSort;
  byMonth: DivesSummary['byMonth'];
  /** Of the whole log, not of the selection: the accent marks the diver's record, ties included. */
  recordDepthM: number | null;
}

export function toLogbookRows({
  dives,
  sort,
  byMonth,
  recordDepthM,
}: LogbookSelection): LogbookRow[] {
  const toRow = (dive: LoggedDive): LogbookRow => ({
    kind: 'dive',
    key: dive.id,
    dive,
    isDeepest: dive.depthMaxM === recordDepthM,
  });
  if (!isGroupedByMonth(sort)) return dives.map(toRow);
  return groupByMonth(dives, byMonth).flatMap(({ month, total, dives: monthDives }) => [
    { kind: 'month', key: month, month, total },
    ...monthDives.map(toRow),
  ]);
}
