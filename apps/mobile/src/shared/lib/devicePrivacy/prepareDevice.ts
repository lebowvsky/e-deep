import { protectAppSwitcher } from './appSwitcher';
import { ensureInstallMarker } from './installMarker';

let preparing: Promise<void> | null = null;

/**
 * Runs once per launch, before any screen: the reinstall check (which may clear SecureStore), then
 * the app switcher protection. A failure is not cached, so a retry runs both again.
 */
export function prepareDevice(): Promise<void> {
  if (preparing === null) {
    const attempt = (async () => {
      await ensureInstallMarker();
      await protectAppSwitcher();
    })();
    preparing = attempt;
    attempt.catch(() => {
      if (preparing === attempt) preparing = null;
    });
  }
  return preparing;
}
