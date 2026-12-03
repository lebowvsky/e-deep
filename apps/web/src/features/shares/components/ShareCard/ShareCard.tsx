import type { ShareSummary } from '@e-deep/shared';
import { useId } from 'react';
import { Avatar } from '@/shared/ui/Avatar';
import { Badge } from '@/shared/ui/Badge';
import { Button, ButtonLink } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { Overline } from '@/shared/ui/Overline';
import { shareCardId } from '../../lib/focusTargets';
import type { ShareCardView } from '../../lib/shareCard';
import styles from './ShareCard.module.scss';

export interface ShareCardProps {
  share: ShareSummary;
  view: ShareCardView;
  /** Initials of the diver, last of the dive team (« et toi »). */
  selfInitials: string;
  onIgnore: (share: ShareSummary) => void;
}

/**
 * A pending proposal (connections.jsx · ShareCard): who added the diver, the dive (site, date,
 * conditions, dive team), and « Ignorer » / « Ajouter à mon carnet », stacked on phones with the
 * main action on top. Focusable, so that the focus can land here when the card before it leaves.
 */
export function ShareCard({ share, view, selfInitials, onIgnore }: ShareCardProps) {
  const titleId = useId();
  return (
    <article
      id={shareCardId(share.id)}
      className={styles.card}
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <div className={styles.head}>
        <Avatar
          className={styles.sender}
          initials={view.senderInitials}
          src={view.avatarUrl ?? undefined}
          color={view.senderColor}
        />
        <div className={styles.heading}>
          <h2 id={titleId} className={styles.title}>
            <strong className={styles.name}>{view.senderName}</strong> t’a ajouté à sa palanquée
          </h2>
          <p className={styles.ago}>{view.receivedAgo}</p>
        </div>
      </div>
      <div className={styles.details}>
        <div className={styles.event}>
          <p className={styles.site}>
            <Icon name="pin" size="md" className={styles.icon} />
            <span className={styles.siteName}>{view.siteName}</span>
            {view.isNewSite && <Badge tone="accent">Nouveau site pour toi</Badge>}
          </p>
          {view.place !== null && <p className={styles.place}>{view.place}</p>}
          <p className={styles.fact}>
            <Icon name="calendar" size="md" className={styles.icon} />
            <time className={styles.when} dateTime={share.startedAt}>
              {view.when}
            </time>
          </p>
          {view.conditions !== null && (
            <p className={styles.fact}>
              <Icon name="boat" size="md" className={styles.icon} />
              {view.conditions}
            </p>
          )}
        </div>
        <div className={styles.team}>
          <Overline as="p">Palanquée</Overline>
          <p className={styles.members}>
            <span className={styles.avatars}>
              {view.team.map((member) => (
                <Avatar
                  key={member.key}
                  className={styles.member}
                  initials={member.initials}
                  color={member.color}
                  size="xs"
                />
              ))}
              <Avatar className={styles.member} initials={selfInitials} tone="neutral" size="xs" />
            </span>
            <span>{view.teamText}</span>
          </p>
        </div>
      </div>
      <p className={styles.hint}>
        <Icon name="info" size="sm" className={styles.hintIcon} />
        Tu saisiras tes propres mesures : profondeur, durée, bloc, notes.
      </p>
      <div className={styles.actions}>
        <Button variant="ghost" className={styles.ignore} onClick={() => onIgnore(share)}>
          Ignorer
        </Button>
        <ButtonLink
          variant="primary"
          icon="plus"
          className={styles.add}
          to={`/dives/new?share=${encodeURIComponent(share.id)}`}
        >
          Ajouter à mon carnet
        </ButtonLink>
      </div>
    </article>
  );
}
