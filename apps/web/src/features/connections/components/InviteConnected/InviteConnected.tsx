import type { BuddyListItem, DiverCard } from '@e-deep/shared';
import { useState } from 'react';
import { avatarColorOf } from '@/shared/lib/avatarColor';
import { formatFullName, formatInitials } from '@e-deep/client/format';
import { Avatar } from '@/shared/ui/Avatar';
import { Badge } from '@/shared/ui/Badge';
import { Button, ButtonLink } from '@/shared/ui/Button';
import { FormField } from '@/shared/ui/FormField';
import { TextInput } from '@/shared/ui/TextInput';
import { contactName, togetherLabel } from '../../lib/contacts';
import styles from './InviteConnected.module.scss';

export interface InviteConnectedProps {
  diver: DiverCard;
  suggestion: BuddyListItem | null;
  /** The connection already has a contact: nothing to offer but the buddies page. */
  linked: boolean;
  contactsReady: boolean;
  /** « Associer à ce contact ». */
  onLink: (buddy: BuddyListItem) => void;
  /** « Créer un contact « Prénom Nom » », with the last name (typed when the profile has none). */
  onCreate: (lastName: string) => void;
  busy: boolean;
  /** Why the link or the creation failed. */
  error: string | null;
}

/**
 * « Vous êtes connectés » (connections.jsx · InviteBody success): the contact of the same name
 * suggested, or a new one named after the profile, or « Plus tard ».
 */
export function InviteConnected({
  diver,
  suggestion,
  linked,
  contactsReady,
  onLink,
  onCreate,
  busy,
  error,
}: InviteConnectedProps) {
  const [typedLastName, setTypedLastName] = useState('');
  const lastName = diver.lastName ?? typedLastName.trim();
  const later = (
    <ButtonLink to="/buddies" variant="ghost" className={styles.wide}>
      Plus tard
    </ButtonLink>
  );

  if (linked) {
    return (
      <div className={styles.actions}>
        <ButtonLink to="/buddies" variant="primary" size="lg" className={styles.wide}>
          Voir mes binômes
        </ButtonLink>
      </div>
    );
  }

  return (
    <>
      {suggestion && (
        <div className={styles.contact}>
          <Avatar
            initials={formatInitials(suggestion.firstName, suggestion.lastName)}
            color={avatarColorOf(suggestion.id)}
            size="sm"
          />
          <div className={styles.contactText}>
            <p className={styles.contactName}>{contactName(suggestion)}</p>
            <p className={styles.contactMeta}>{togetherLabel(suggestion.diveCount)}</p>
          </div>
          <Badge>Suggéré</Badge>
        </div>
      )}
      {contactsReady && !suggestion && diver.lastName === null && (
        <FormField
          label="Nom du contact"
          hint="Son profil n’a pas de nom de famille."
          className={styles.field}
        >
          <TextInput
            value={typedLastName}
            autoComplete="off"
            readOnly={busy}
            onChange={(event) => setTypedLastName(event.target.value)}
          />
        </FormField>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <div className={styles.actions}>
        {suggestion && (
          <Button
            variant="primary"
            size="lg"
            icon="link"
            className={styles.wide}
            aria-busy={busy || undefined}
            onClick={busy ? undefined : () => onLink(suggestion)}
          >
            Associer à ce contact
          </Button>
        )}
        {contactsReady && !suggestion && (
          <Button
            variant="primary"
            size="lg"
            icon="plus"
            className={styles.wide}
            aria-busy={busy || undefined}
            aria-disabled={lastName === '' || undefined}
            onClick={busy || lastName === '' ? undefined : () => onCreate(lastName)}
          >
            Créer un contact « {formatFullName(diver.firstName, lastName || null)} »
          </Button>
        )}
        {later}
      </div>
    </>
  );
}
