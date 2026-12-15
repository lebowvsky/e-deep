import type { ConnectionView } from '@e-deep/shared';
import { formatDayMonth } from '@e-deep/client/format';
import { Button } from '@/shared/ui/Button';
import { rowId } from '../../lib/rowIds';
import { DiverRow } from '../DiverRow';
import { SectionCard } from '../SectionCard';
import styles from './SentRequests.module.scss';

export interface SentRequestsProps {
  requests: readonly ConnectionView[];
  onCancel: (request: ConnectionView) => void;
  busyId: string | null;
}

/** « Demandes envoyées · N » (connections.jsx · SentCard), hidden at 0. */
export function SentRequests({ requests, onCancel, busyId }: SentRequestsProps) {
  if (requests.length === 0) return null;
  return (
    <SectionCard titleId="buddies-sent-title" title="Demandes envoyées" count={requests.length}>
      <ul className={styles.list}>
        {requests.map((request) => {
          const busy = busyId === request.diver.id;
          return (
            <DiverRow
              key={request.diver.id}
              id={rowId(request.diver.id)}
              diver={request.diver}
              meta={`En attente · envoyée le ${formatDayMonth(request.createdAt)}`}
              actions={
                <Button
                  variant="ghost"
                  aria-disabled={busy || undefined}
                  aria-busy={busy || undefined}
                  onClick={busy ? undefined : () => onCancel(request)}
                >
                  Annuler
                </Button>
              }
            />
          );
        })}
      </ul>
    </SectionCard>
  );
}
