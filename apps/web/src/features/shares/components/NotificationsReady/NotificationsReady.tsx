import type { ShareSummary } from '@e-deep/shared';
import { useEffect, useState } from 'react';
import { formatInitials } from '@e-deep/client/format';
import { useCurrentDiver } from '@/shared/session/hooks/useCurrentDiver';
import { useToast } from '@/shared/ui/Toast';
import { useDeclineShare } from '../../hooks/useDeclineShare';
import { focusAfterShare } from '../../lib/focusTargets';
import {
  ACTION_FAILED,
  isShareUnavailable,
  SHARE_IGNORED,
  SHARE_UNAVAILABLE,
} from '../../lib/messages';
import { toShareCardView } from '../../lib/shareCard';
import type { NotificationsData } from '../../types';
import { ConnectionRequestsBanner } from '../ConnectionRequestsBanner';
import { IgnoreShareDialog } from '../IgnoreShareDialog';
import { ShareCard } from '../ShareCard';
import { SharesEmpty } from '../SharesEmpty';
import styles from './NotificationsReady.module.scss';

export interface NotificationsReadyProps {
  data: NotificationsData;
}

/**
 * `/notifications` once read (connections.jsx · NotificationsDesktop, NotificationsMobile): the
 * banner of the connection requests, then the proposals, or the empty state. Stays mounted when
 * the last card leaves, so that the focus can go to the title of the page.
 */
export function NotificationsReady({ data }: NotificationsReadyProps) {
  const { shares, connectionRequests, sites } = data;
  const me = useCurrentDiver();
  const { notify } = useToast();
  const decline = useDeclineShare();
  const [ignoring, setIgnoring] = useState<ShareSummary | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ id: string } | null>(null);
  // Read once: « il y a 2 h » does not move while the page is open.
  const [now] = useState(() => new Date());
  const selfInitials = formatInitials(me.firstName, me.lastName);

  // The dialog gives the focus back to « Ignorer » first; this runs after it, once the card left.
  useEffect(() => {
    if (focusTarget) document.getElementById(focusTarget.id)?.focus();
  }, [focusTarget]);

  const ignore = (share: ShareSummary) => {
    const next = focusAfterShare(shares, share.id);
    decline.mutate(share.id, {
      onSuccess: () => {
        setIgnoring(null);
        setFocusTarget({ id: next });
        notify(SHARE_IGNORED);
      },
      onError: (error) => {
        if (!isShareUnavailable(error)) {
          notify(ACTION_FAILED);
          return;
        }
        // Accepted meanwhile (another tab): the list is read again, the card leaves with it.
        setIgnoring(null);
        setFocusTarget({ id: next });
        notify(SHARE_UNAVAILABLE);
      },
    });
  };

  return (
    <div className={styles.root}>
      <ConnectionRequestsBanner count={connectionRequests} />
      {shares.length === 0 ? (
        <SharesEmpty />
      ) : (
        <section className={styles.list} aria-labelledby="notifications-shares-title">
          <h2 id="notifications-shares-title" className={styles.listTitle}>
            Propositions de plongée · {shares.length}
          </h2>
          {shares.map((share) => (
            <ShareCard
              key={share.id}
              share={share}
              view={toShareCardView(share, sites, now)}
              selfInitials={selfInitials}
              onIgnore={setIgnoring}
            />
          ))}
        </section>
      )}
      <IgnoreShareDialog
        share={ignoring}
        busy={decline.isPending}
        onCancel={() => setIgnoring(null)}
        onConfirm={ignore}
      />
    </div>
  );
}
