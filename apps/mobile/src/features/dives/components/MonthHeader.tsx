import type { MonthTotal } from '@e-deep/client/dives';
import {
  capitalize,
  formatDiveCount,
  formatHoursMinutes,
  formatMonthYear,
} from '@e-deep/client/format';
import { memo } from 'react';

import { SectionHeader } from '@/shared/ui/SectionHeader';

import { spokenMonth } from '../diveText';

interface MonthHeaderProps {
  /** `YYYY-MM` */
  month: string;
  total: MonthTotal;
}

export const MonthHeader = memo(function MonthHeader({ month, total }: MonthHeaderProps) {
  return (
    <SectionHeader
      title={capitalize(formatMonthYear(month))}
      total={`${formatDiveCount(total.count)} · ${formatHoursMinutes(total.minutes)}`}
      spoken={spokenMonth(month, total)}
    />
  );
});
