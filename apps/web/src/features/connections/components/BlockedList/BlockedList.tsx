import type { BlockedDiver } from '@e-deep/shared';
import { formatDiveDate } from '@e-deep/client/format';
import { Button } from '@/shared/ui/Button';
import { Disclosure } from '@/shared/ui/Disclosure';
import { rowId } from '../../lib/rowIds';
import { DiverRow } from '../DiverRow';
import styles from './BlockedList.module.scss';

export interface BlockedListProps {
  blocked: readonly BlockedDiver[];
  onUnblock: (blocked: BlockedDiver) => void;
  busyId: string | null;
}

/** « Plongeurs bloqués · N » (connections.jsx · BlockedDisclosure): folded, hidden at 0. */
export function BlockedList({ blocked, onUnblock, busyId }: BlockedListProps) {
  if (blocked.length === 0) return null;
  return (
    <Disclosure summary="Plongeurs bloqués" count={blocked.length} icon="ban">
      <ul className={styles.list} aria-label="Plongeurs bloqués">
        {blocked.map((item) => {
          const busy = busyId === item.diver.id;
          return (
            <DiverRow
              key={item.diver.id}
              id={rowId(item.diver.id)}
              diver={item.diver}
              meta={`Depuis le ${formatDiveDate(item.blockedAt)}`}
              actions={
                <Button
                  variant="ghost"
                  aria-disabled={busy || undefined}
                  aria-busy={busy || undefined}
                  onClick={busy ? undefined : () => onUnblock(item)}
                >
                  Débloquer
                </Button>
              }
            />
          );
        })}
      </ul>
    </Disclosure>
  );
}
