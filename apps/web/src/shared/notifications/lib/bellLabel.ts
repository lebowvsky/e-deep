// Texts of the bell (design/pages/binomes-notifications.md · Navigation).

/** Accessible name of the bell and of the « Notifications » entry: the count when there is one. */
export function bellLabel(total: number): string {
  return total === 0 ? 'Notifications' : `Notifications, ${total} en attente`;
}

/** What the live region says when the count changes. */
export function bellAnnouncement(total: number): string {
  if (total === 0) return 'Aucune notification en attente';
  return `${total} ${total > 1 ? 'notifications' : 'notification'} en attente`;
}
