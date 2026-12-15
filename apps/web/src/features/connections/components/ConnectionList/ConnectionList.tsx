import type { BuddyListItem, ConnectionView } from '@e-deep/shared';
import { formatDiveCount, formatInstantMonthYear } from '@e-deep/client/format';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { Menu, type MenuAction } from '@/shared/ui/Menu';
import { contactName, diverName, linkedContactOf } from '../../lib/contacts';
import { CONNECTIONS_TITLE_ID } from '../../lib/focusTargets';
import { rowId } from '../../lib/rowIds';
import { DiverRow } from '../DiverRow';
import { SectionCard } from '../SectionCard';
import styles from './ConnectionList.module.scss';

export interface ConnectionListProps {
  connections: readonly ConnectionView[];
  /** The contacts of the dive team (« Contact : … · N plongées »). */
  buddies: readonly BuddyListItem[];
  /** « Associer à un contact », « Associer à un autre contact ». */
  onLink: (connection: ConnectionView) => void;
  /** « Dissocier ». */
  onUnlink: (connection: ConnectionView) => void;
  onRemove: (connection: ConnectionView) => void;
  onBlock: (connection: ConnectionView) => void;
}

interface ContactZoneProps {
  connection: ConnectionView;
  contact: BuddyListItem | null;
  onLink: () => void;
}

/** « Contact : Lucas Bernard · 24 plongées », or « Non associé » + « Associer à un contact ». */
function ContactZone({ connection, contact, onLink }: ContactZoneProps) {
  if (contact) {
    return (
      <p className={styles.contact}>
        <Icon name="link" size="sm" className={styles.linkIcon} />
        <span>
          Contact : <span className={styles.contactName}>{contactName(contact)}</span>
          <span className={styles.dives}> · {formatDiveCount(contact.diveCount)}</span>
        </span>
      </p>
    );
  }
  // Linked, but the contacts are not read yet: nothing rather than a wrong « Non associé ».
  if (connection.linkedBuddyId !== null) return null;
  return (
    <div className={styles.unlinked}>
      <Badge tone="warning" className={styles.unlinkedTag}>
        Non associé
      </Badge>
      <Button icon="link" className={styles.linkButton} onClick={onLink}>
        Associer à un contact
      </Button>
    </div>
  );
}

/**
 * « Mes connexions · N » (connections.jsx · ConnectionsCard): each connection, its contact of the
 * dive team, and its « … » menu.
 */
export function ConnectionList({
  connections,
  buddies,
  onLink,
  onUnlink,
  onRemove,
  onBlock,
}: ConnectionListProps) {
  return (
    <SectionCard titleId={CONNECTIONS_TITLE_ID} title="Mes connexions" count={connections.length}>
      <p className={styles.help}>
        Associe chaque connexion au contact de ta palanquée : c’est ce qui lui permet de recevoir
        tes propositions de plongée.
      </p>
      {connections.length === 0 ? (
        <p className={styles.empty}>
          Aucune connexion pour l’instant. Montre ton QR à un binôme, ou cherche son pseudo.
        </p>
      ) : (
        <ul className={styles.list}>
          {connections.map((connection) => {
            const name = diverName(connection.diver);
            const linked = connection.linkedBuddyId !== null;
            const actions: MenuAction[] = [
              ...(linked
                ? [
                    {
                      id: 'relink',
                      label: 'Associer à un autre contact',
                      icon: 'link',
                      onSelect: () => onLink(connection),
                    } satisfies MenuAction,
                    {
                      id: 'unlink',
                      label: 'Dissocier',
                      icon: 'unlink',
                      onSelect: () => onUnlink(connection),
                    } satisfies MenuAction,
                  ]
                : []),
              {
                id: 'remove',
                label: 'Retirer la connexion',
                icon: 'close',
                onSelect: () => onRemove(connection),
              },
              {
                id: 'block',
                label: 'Bloquer',
                icon: 'ban',
                tone: 'danger',
                onSelect: () => onBlock(connection),
              },
            ];
            return (
              <DiverRow
                key={connection.diver.id}
                id={rowId(connection.diver.id)}
                diver={connection.diver}
                badge={<Badge tone="accent">E-Deep</Badge>}
                meta={
                  connection.acceptedAt
                    ? `Connectés depuis ${formatInstantMonthYear(connection.acceptedAt)}`
                    : 'Connectés'
                }
                contact={
                  <ContactZone
                    connection={connection}
                    contact={linkedContactOf(connection, buddies)}
                    onLink={() => onLink(connection)}
                  />
                }
                menu={
                  <Menu
                    actions={actions}
                    trigger="framed"
                    triggerLabel={`Actions pour ${name}`}
                    menuLabel={`Actions pour ${name}`}
                  />
                }
              />
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}
