import type { BuddyListItem, ConnectionView } from '@e-deep/shared';
import { useId, useState } from 'react';
import { isApiHttpError } from '@/shared/lib/apiClient';
import { matchesText, foldText } from '@/shared/lib/textMatch';
import { Combobox } from '@/shared/ui/Combobox';
import { FormField } from '@/shared/ui/FormField';
import { Icon } from '@/shared/ui/Icon';
import { Sheet } from '@/shared/ui/Sheet';
import { TextInput } from '@/shared/ui/TextInput';
import { formatFullName } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { useCreateLinkedContact, useLinkContact } from '../../hooks/useConnectionActions';
import { contactChoices, contactName, diverName, type ContactChoice } from '../../lib/contacts';
import type { ContactsState } from '../../types';
import { ACTION_FAILED } from '../../lib/messages';
import styles from './LinkContactSheet.module.scss';

export interface LinkContactSheetProps {
  /** The connection to link (mount the sheet with `key` = its diver: a fresh state each time). */
  connection: ConnectionView;
  buddies: readonly BuddyListItem[];
  /** Whether `buddies` is known: nothing is offered before (no duplicate of a contact unseen). */
  contactsState: ContactsState;
  /** The accepted connections, to name the one a contact is already linked to. */
  accepted: readonly ConnectionView[];
  onClose: () => void;
  /** The contact is linked (an existing one, or a new one): `name` of the contact. */
  onLinked: (name: string) => void;
}

function errorMessage(error: unknown): string | null {
  if (!error) return null;
  if (isApiHttpError(error, 409, 'buddy-link-conflict')) {
    return 'Ce contact est déjà associé à une autre connexion.';
  }
  if (isApiHttpError(error, 404) || isApiHttpError(error, 422)) {
    return 'Ce contact ou cette connexion n’existe plus. Recharge la page.';
  }
  return ACTION_FAILED;
}

/** The options matching the text typed, in their order (the suggested contact first). */
const filterChoices = (choices: readonly ContactChoice[], query: string) =>
  choices.filter((choice) => matchesText(foldText(choice.label), query));

/**
 * « Associer à un contact » (connections.jsx · LinkContactPopover): a bottom sheet on phones, a
 * dialog from the tablet. A contact of the dive team, the one of the same name suggested first, or
 * a new contact named after the profile.
 */
export function LinkContactSheet({
  connection,
  buddies,
  contactsState,
  accepted,
  onClose,
  onLinked,
}: LinkContactSheetProps) {
  const link = useLinkContact();
  const create = useCreateLinkedContact();
  const [query, setQuery] = useState('');
  const [typedLastName, setTypedLastName] = useState('');
  const hintId = useId();

  const { diver } = connection;
  const name = diverName(diver);
  const choices = contactChoices(buddies, diver, accepted);
  const lastName = diver.lastName ?? typedLastName.trim();
  const busy = link.isPending || create.isPending;
  const error = errorMessage(link.error ?? create.error);
  const ready = contactsState.status === 'ready';
  // A connection already linked keeps its contact: the API would hand it back, not create one.
  const canCreate = ready && connection.linkedBuddyId === null;

  const close = () => {
    if (!busy) onClose();
  };

  const linkTo = (choice: ContactChoice) => {
    if (busy) return;
    create.reset();
    link.mutate(
      { buddyId: choice.buddy.id, diverId: diver.id, previousBuddyId: connection.linkedBuddyId },
      { onSuccess: () => onLinked(choice.label) },
    );
  };

  const createContact = () => {
    if (busy || !canCreate || lastName === '') return;
    link.reset();
    create.mutate(
      { diverId: diver.id, firstName: diver.firstName, lastName },
      { onSuccess: (contact) => onLinked(contactName(contact)) },
    );
  };

  return (
    <Sheet
      open
      onClose={close}
      title={`Associer ${name} à un contact`}
      height="content"
      dialogFromTablet
    >
      <div className={styles.body}>
        {contactsState.status === 'loading' && (
          <p className={styles.status} role="status">
            Chargement de tes contacts…
          </p>
        )}
        {contactsState.status === 'error' && (
          <div className={styles.status} role="alert">
            <p>Tes contacts n’ont pas pu être chargés.</p>
            <Button variant="secondary" onClick={contactsState.retry}>
              Réessayer
            </Button>
          </div>
        )}
        {ready && choices.length > 0 && (
          <FormField label="Associer à un contact de ta palanquée">
            <Combobox
              options={choices}
              inputValue={query}
              onInputChange={setQuery}
              onSelect={linkTo}
              filter={filterChoices}
              optionIcon="users"
              emptyMessage="Aucun contact de ce nom."
              placeholder="Nom d’un contact…"
            />
          </FormField>
        )}
        {canCreate && (
          <div className={styles.create}>
            {diver.lastName === null && (
              <FormField label="Nom du contact" hint="Son profil n’a pas de nom de famille.">
                <TextInput
                  value={typedLastName}
                  autoComplete="off"
                  readOnly={busy}
                  onChange={(event) => setTypedLastName(event.target.value)}
                />
              </FormField>
            )}
            <button
              type="button"
              className={styles.createButton}
              aria-describedby={hintId}
              aria-disabled={busy || lastName === '' || undefined}
              aria-busy={create.isPending || undefined}
              onClick={createContact}
            >
              <Icon name="plus" size="md" weight="bold" />
              <span className={styles.createText}>
                <span className={styles.createLabel}>
                  Créer un contact « {formatFullName(diver.firstName, lastName || null)} »
                </span>
                <span id={hintId} className={styles.createHint}>
                  Prénom et nom repris de son profil
                </span>
              </span>
            </button>
          </div>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <p className={styles.note}>
          Une fois l’association faite, {diver.firstName} recevra une proposition quand tu l’ajoutes
          à ta palanquée.
        </p>
      </div>
    </Sheet>
  );
}
