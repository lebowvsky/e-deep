import type { BuddyListItem, DiverCard } from '@e-deep/shared';
import type { ReactNode } from 'react';
import { avatarColorOf } from '@/shared/lib/avatarColor';
import { cx } from '@/shared/lib/classNames';
import { formatFullName, formatInitials, formatInstantMonthYear } from '@/shared/lib/format';
import { Avatar } from '@/shared/ui/Avatar';
import { Button, ButtonLink } from '@/shared/ui/Button';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { LiveRegion } from '@/shared/ui/LiveRegion';
import { Overline } from '@/shared/ui/Overline';
import { Skeleton } from '@/shared/ui/Skeleton';
import { diverName } from '../../lib/contacts';
import type { InviteState } from '../../types';
import { InviteConnected } from '../InviteConnected';
import styles from './InviteCard.module.scss';

export interface InviteCardProps {
  state: InviteState;
  onConfirm: () => void;
  confirming: boolean;
  /** The confirmation failed (network, server): the screen stays, a message says so. */
  confirmFailed: boolean;
  /** « Session : {name} ». */
  sessionName: string;
  /** « Changer de compte »: sign out, then sign in again with this invitation as `next`. */
  onChangeAccount: () => void;
  onLink: (buddy: BuddyListItem) => void;
  onCreate: (lastName: string) => void;
  linking: boolean;
  linkError: string | null;
}

const CONNECTED_TITLE = 'Vous êtes connectés';

function DiverAvatar({ diver, success = false }: { diver: DiverCard; success?: boolean }) {
  return (
    <span className={styles.avatarWrap}>
      <Avatar
        initials={formatInitials(diver.firstName, diver.lastName)}
        src={diver.avatarUrl ?? undefined}
        color={avatarColorOf(diver.id)}
        size="xxl"
      />
      {success && (
        <span className={styles.success} aria-hidden="true">
          <Icon name="check" size="sm" weight="bold" />
        </span>
      )}
    </span>
  );
}

interface NoticeProps {
  icon: IconName;
  title: string;
  text: string;
  action: ReactNode;
}

/** A screen without a diver: an icon in a circle, a title, a text, one action. */
function Notice({ icon, title, text, action }: NoticeProps) {
  return (
    <>
      <span className={styles.noticeIcon} aria-hidden="true">
        <Icon name={icon} size="xxl" />
      </span>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.text}>{text}</p>
      <div className={styles.actions}>{action}</div>
    </>
  );
}

/**
 * The card of `/invite/:token` (connections.jsx · InviteCard), one screen per state: loading,
 * confirmation, connected, already connected, invalid link (the same for every reason), too many
 * attempts, network error.
 */
export function InviteCard(props: InviteCardProps) {
  const { state } = props;
  return (
    <section
      className={cx(styles.card, state.status === 'loading' && styles.loading)}
      aria-busy={state.status === 'loading' || undefined}
    >
      <InviteBody {...props} />
      {/* Mounted with the card, so that the confirmation is announced when it lands. */}
      <LiveRegion visuallyHidden>
        {state.status === 'connected' ? CONNECTED_TITLE : null}
      </LiveRegion>
    </section>
  );
}

function InviteBody({
  state,
  onConfirm,
  confirming,
  confirmFailed,
  sessionName,
  onChangeAccount,
  onLink,
  onCreate,
  linking,
  linkError,
}: InviteCardProps) {
  switch (state.status) {
    case 'loading':
      return (
        <>
          <Skeleton shape="block" className={styles.skeletonAvatar} />
          <Skeleton className={styles.skeletonTitle} />
          <Skeleton className={styles.skeletonLine} />
        </>
      );
    case 'invalid':
      return (
        <Notice
          icon="unlink"
          title="Ce lien d’invitation n’est pas valide"
          text="Il a peut-être été régénéré. Demande à ton binôme de te montrer son QR à nouveau."
          action={
            <ButtonLink to="/buddies" size="lg" className={styles.wide}>
              Aller à mes binômes
            </ButtonLink>
          }
        />
      );
    case 'throttled':
      return (
        <Notice
          icon="clock"
          title="Trop de tentatives"
          text="Réessaie dans quelques minutes."
          action={
            <ButtonLink to="/buddies" size="lg" className={styles.wide}>
              Aller à mes binômes
            </ButtonLink>
          }
        />
      );
    case 'error':
      return (
        <Notice
          icon="wifi"
          title="L’invitation n’a pas pu être chargée"
          text="Vérifie ta connexion, puis réessaie."
          action={
            <Button size="lg" icon="refresh" className={styles.wide} onClick={state.retry}>
              Réessayer
            </Button>
          }
        />
      );
    case 'already':
      return (
        <>
          <DiverAvatar diver={state.diver} />
          <h1 className={styles.title}>Vous êtes déjà connectés</h1>
          <p className={styles.text}>
            {diverName(state.diver)} fait partie de tes connexions
            {state.since ? ` depuis ${formatInstantMonthYear(state.since)}` : ''}.
          </p>
          <div className={styles.actions}>
            <ButtonLink to="/buddies" variant="primary" size="lg" className={styles.wide}>
              Voir mes binômes
            </ButtonLink>
          </div>
        </>
      );
    case 'connected':
      return (
        <>
          <DiverAvatar diver={state.diver} success />
          <h1 className={styles.title}>{CONNECTED_TITLE}</h1>
          <p className={styles.text}>
            Associe {state.diver.firstName} à ton contact pour lui proposer tes prochaines plongées.
          </p>
          <InviteConnected
            diver={state.diver}
            suggestion={state.suggestion}
            linked={state.linked}
            contactsReady={state.contactsReady}
            onLink={onLink}
            onCreate={onCreate}
            busy={linking}
            error={linkError}
          />
        </>
      );
    case 'confirm':
      return (
        <>
          <DiverAvatar diver={state.diver} />
          <Overline className={styles.overline}>Invitation</Overline>
          <h1 className={cx(styles.title, styles.question)}>
            Te connecter avec {formatFullName(state.diver.firstName, state.diver.lastName)} ?
          </h1>
          <p className={styles.text}>
            Vous pourrez vous proposer vos plongées. {state.diver.firstName} ne verra pas ton
            carnet.
          </p>
          {confirmFailed && (
            <p className={styles.error} role="alert">
              La connexion n’a pas abouti. Réessaie.
            </p>
          )}
          <div className={styles.actions}>
            <Button
              variant="primary"
              size="lg"
              icon="check"
              className={styles.wide}
              aria-busy={confirming || undefined}
              onClick={onConfirm}
            >
              Confirmer la connexion
            </Button>
            <ButtonLink to="/buddies" variant="ghost" className={styles.wide}>
              Annuler
            </ButtonLink>
          </div>
          <p className={styles.session}>
            Session : <span className={styles.sessionName}>{sessionName}</span> ·{' '}
            <button type="button" className={styles.switch} onClick={onChangeAccount}>
              Changer de compte
            </button>
          </p>
        </>
      );
  }
}
