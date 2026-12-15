import type { CertificationLevelRef } from '@e-deep/shared';
import {
  formatDiveCount,
  formatDiverCount,
  formatDiverLevel,
  formatMonthYear,
} from '@e-deep/client/format';
import { Button, ButtonLink } from '@/shared/ui/Button';
import { Overline } from '@/shared/ui/Overline';
import { yearMonthOf } from '@e-deep/client/dives';
import type { DiveLogOverview } from '@e-deep/client/dives';
import styles from './DivesHeader.module.scss';

export interface DivesHeaderProps {
  /** The diver's level (eyebrow « Carnet de plongée · N2 FFESSM »). */
  level: CertificationLevelRef;
  /** Whole log; `null` hides the subtitle (empty log). */
  log: DiveLogOverview | null;
  /** Export and New dive; hidden on the empty log, whose card holds the CTAs. Default true. */
  showActions?: boolean;
  onExport: () => void;
}

/** Page header: eyebrow, h1, log subtitle, Export and New dive (≥ 768px; FAB below). */
export function DivesHeader({ level, log, showActions = true, onExport }: DivesHeaderProps) {
  const firstDive = log?.firstDiveDate;
  return (
    <header className={styles.header}>
      <div className={styles.heading}>
        <Overline tone="accent" as="p" className={styles.eyebrow}>
          <span className={styles.eyebrowLong}>
            Carnet de plongée · {formatDiverLevel(level.code, level.agency, ' ')}
          </span>
          <span className={styles.eyebrowShort}>
            Carnet{log && ` · ${formatDiveCount(log.totalDives)}`}
          </span>
        </Overline>
        <h1 className={styles.title}>Mes plongées</h1>
        {log && firstDive && (
          <p className={styles.subtitle}>
            {formatDiveCount(log.totalDives)} depuis {formatMonthYear(yearMonthOf(firstDive))}.{' '}
            <span className={styles.divers}>Avec {formatDiverCount(log.diverCount)}.</span>
          </p>
        )}
      </div>
      {showActions && (
        <div className={styles.actions}>
          <Button icon="download" onClick={onExport}>
            Exporter
          </Button>
          <ButtonLink to="/dives/new" variant="primary" icon="plus">
            Nouvelle plongée
          </ButtonLink>
        </div>
      )}
    </header>
  );
}
