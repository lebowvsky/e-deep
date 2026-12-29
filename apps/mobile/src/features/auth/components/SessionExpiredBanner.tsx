import { NoticeBanner } from './NoticeBanner';

function messageOf(unsyncedCount: number | null): string {
  if (unsyncedCount === null || unsyncedCount === 0) {
    return 'Reconnecte-toi : tes données sont gardées sur l’appareil.';
  }
  return unsyncedCount === 1
    ? 'Reconnecte-toi : ta modification est gardée sur l’appareil.'
    : `Reconnecte-toi : tes ${unsyncedCount} modifications sont gardées sur l’appareil.`;
}

/** Above the sign-in once a session has expired (screen 52): the data is hidden, not lost. */
export function SessionExpiredBanner({ unsyncedCount }: { unsyncedCount: number | null }) {
  return (
    <NoticeBanner tone="info" title="Ta session a expiré" message={messageOf(unsyncedCount)} />
  );
}
