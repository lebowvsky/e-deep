import { File, Paths } from 'expo-file-system';

import { clearSecureStore } from '@/shared/lib/secureStore/secureStore';

import { excludeFromBackup } from '../../../../modules/device-privacy';

const MARKER_NAME = '.e-deep-installed';

/**
 * D57: the iOS Keychain survives an uninstall, the app's files do not. A missing marker file means a
 * first launch (or a reinstall): the secrets left by a previous install are cleared, then the marker
 * is written. Must run before anything reads SecureStore. A failure leaves no marker, so the next
 * launch clears again. Harmless on Android, where uninstalling removes both.
 */
export async function ensureInstallMarker(): Promise<void> {
  const marker = new File(Paths.document, MARKER_NAME);
  if (!marker.exists) {
    await clearSecureStore();
    marker.create();
  }
  // Out of the backup, at every launch (idempotent): restored by iCloud after a reinstall, the
  // marker would keep the secrets that survived in the Keychain. Also covers a marker written
  // before the flag was set, or whose flag was lost.
  excludeFromBackup(marker.uri);
}
