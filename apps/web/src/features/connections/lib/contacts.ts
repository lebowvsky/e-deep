// The contact of the dive team (`buddies`) a connection is linked to: the one shown on its row,
// the one suggested, the ones offered to link.
import type { BuddyListItem, ConnectionView, DiverCard } from '@e-deep/shared';
import { formatDiveCount, formatFullName } from '@/shared/lib/format';
import { foldText } from '@/shared/lib/textMatch';
import type { ComboboxOption } from '@/shared/ui/Combobox';

export const diverName = (diver: Pick<DiverCard, 'firstName' | 'lastName'>) =>
  formatFullName(diver.firstName, diver.lastName);

export const contactName = (buddy: Pick<BuddyListItem, 'firstName' | 'lastName'>) =>
  formatFullName(buddy.firstName, buddy.lastName);

/** « Élise Marchand » and « elise  MARCHAND » are the same person: case and accents ignored. */
export function isSameName(
  diver: Pick<DiverCard, 'firstName' | 'lastName'>,
  buddy: Pick<BuddyListItem, 'firstName' | 'lastName'>,
): boolean {
  const fold = (first: string, last: string | null) =>
    foldText(`${first} ${last ?? ''}`)
      .replace(/\s+/g, ' ')
      .trim();
  return fold(diver.firstName, diver.lastName) === fold(buddy.firstName, buddy.lastName);
}

/** A contact free for `diverId`: linked to nobody, or already to them. */
const isFreeFor = (buddy: BuddyListItem, diverId: string) =>
  buddy.linkedDiverId === null || buddy.linkedDiverId === diverId;

/** The contact of the same first and last name, not linked to another connection; `null` if none. */
export function suggestedContact(
  buddies: readonly BuddyListItem[],
  diver: DiverCard,
): BuddyListItem | null {
  return buddies.find((buddy) => isFreeFor(buddy, diver.id) && isSameName(diver, buddy)) ?? null;
}

/** « 24 plongées ensemble » */
export const togetherLabel = (diveCount: number) => `${formatDiveCount(diveCount)} ensemble`;

export interface ContactChoice extends ComboboxOption {
  buddy: BuddyListItem;
}

/**
 * The contacts offered to link `diver` to (connections.jsx · LinkContactPopover): the suggested one
 * first, tagged « Suggéré », then the others in the list's order (most dives together first). A
 * contact linked to another connection is listed but not choosable (« Déjà associé à … »), as is
 * the one already linked to `diver`.
 */
export function contactChoices(
  buddies: readonly BuddyListItem[],
  diver: DiverCard,
  accepted: readonly ConnectionView[],
): ContactChoice[] {
  const suggested = suggestedContact(buddies, diver);
  const nameOf = (diverId: string) => {
    const connection = accepted.find((item) => item.diver.id === diverId);
    return connection ? diverName(connection.diver) : 'une autre connexion';
  };
  const choiceOf = (buddy: BuddyListItem): ContactChoice => {
    const linkedElsewhere = buddy.linkedDiverId !== null && buddy.linkedDiverId !== diver.id;
    const isCurrent = buddy.linkedDiverId === diver.id;
    let description = `Ton contact · ${togetherLabel(buddy.diveCount)}`;
    if (linkedElsewhere && buddy.linkedDiverId !== null) {
      description = `Déjà associé à ${nameOf(buddy.linkedDiverId)}`;
    } else if (isCurrent) {
      description = 'Contact associé actuellement';
    }
    return {
      id: buddy.id,
      label: contactName(buddy),
      description,
      tag: buddy === suggested && !isCurrent ? 'Suggéré' : undefined,
      disabled: linkedElsewhere || isCurrent,
      buddy,
    };
  };
  const rest = buddies.filter((buddy) => buddy !== suggested);
  return [...(suggested ? [suggested] : []), ...rest].map(choiceOf);
}

/** The contact linked to a connection, among the diver's contacts (`null` while unknown). */
export function linkedContactOf(
  connection: ConnectionView,
  buddies: readonly BuddyListItem[],
): BuddyListItem | null {
  if (connection.linkedBuddyId === null) return null;
  return buddies.find((buddy) => buddy.id === connection.linkedBuddyId) ?? null;
}

/** « …/invite/Qm8rT2xV9kL4pZ7w »: the end of the link, which the box can show. */
export function shortInviteLink(url: string): string {
  try {
    return `…${new URL(url).pathname}`;
  } catch {
    return url;
  }
}

/**
 * The element to focus once `removedId` leaves `ids` (a row refused, removed, blocked): the next
 * row, or else the previous one, or else `null` (the title of the card).
 */
export function nextFocusId(ids: readonly string[], removedId: string): string | null {
  const index = ids.indexOf(removedId);
  if (index === -1) return null;
  return ids[index + 1] ?? ids[index - 1] ?? null;
}
