import type { ConnectionView } from '@e-deep/shared';
import { formatDaysAgo } from '@e-deep/client/format';
import { Button } from '@/shared/ui/Button';
import { DiverRow } from '../DiverRow';
import { SectionCard } from '../SectionCard';
import { rowId } from '../../lib/rowIds';
import styles from './ReceivedRequests.module.scss';

export interface ReceivedRequestsProps {
  requests: readonly ConnectionView[];
  onAccept: (request: ConnectionView) => void;
  onRefuse: (request: ConnectionView) => void;
  /** The diver whose request is being answered: its buttons wait. */
  busyId: string | null;
}

/**
 * « Demandes reçues · N » (connections.jsx · ReceivedCard), hidden at 0. A pending request always
 * comes from the search (a QR connects at once): « Via ton pseudo ».
 */
export function ReceivedRequests({ requests, onAccept, onRefuse, busyId }: ReceivedRequestsProps) {
  if (requests.length === 0) return null;
  return (
    <SectionCard
      titleId="buddies-received-title"
      title="Demandes reçues"
      count={requests.length}
      tone="accent"
    >
      <ul className={styles.list}>
        {requests.map((request) => {
          const busy = busyId === request.diver.id;
          return (
            <DiverRow
              key={request.diver.id}
              id={rowId(request.diver.id)}
              diver={request.diver}
              meta={`Via ton pseudo · ${formatDaysAgo(request.createdAt)}`}
              actionsLayout="stack"
              actions={
                <>
                  <Button
                    variant="ghost"
                    className={styles.refuse}
                    aria-disabled={busy || undefined}
                    onClick={busy ? undefined : () => onRefuse(request)}
                  >
                    Refuser
                  </Button>
                  <Button
                    variant="primary"
                    icon="check"
                    aria-disabled={busy || undefined}
                    aria-busy={busy || undefined}
                    onClick={busy ? undefined : () => onAccept(request)}
                  >
                    Accepter
                  </Button>
                </>
              }
            />
          );
        })}
      </ul>
    </SectionCard>
  );
}
