/** Title of `/notifications`: it takes the focus once the last proposal is ignored. */
export const NOTIFICATIONS_TITLE_ID = 'notifications-title';

/** The card of a proposal: it takes the focus when the one before it is ignored. */
export const shareCardId = (shareId: string) => `share-${shareId}`;

/**
 * Where the focus goes once `shareId` leaves the list: the next card, else the one before, else
 * the title of the page.
 */
export function focusAfterShare(shares: readonly { id: string }[], shareId: string): string {
  const index = shares.findIndex(({ id }) => id === shareId);
  const next = index === -1 ? undefined : (shares[index + 1] ?? shares[index - 1]);
  return next ? shareCardId(next.id) : NOTIFICATIONS_TITLE_ID;
}
