import type { HealthPolicyVersion } from '@e-deep/shared';

/**
 * Label of the health data consent box (web `/welcome` and `/consent`, mobile re-consent, D38),
 * per policy version: a new version added to the contract does not compile until its text is
 * written here. Wording validated by the product owner (docs/plans/auth-screens.md §5). The
 * product name comes from the app (`APP_NAME`), never written here.
 */
const HEALTH_CONSENT_TEXT = {
  '2026-11': (appName) =>
    `J’accepte que ${appName} enregistre mes données de plongée, dont certaines sont des données de santé (profondeurs, durées, paliers, incidents), pour tenir mon carnet. Elles ne sont visibles que par moi. Je peux retirer cet accord à tout moment en supprimant mon compte.`,
} as const satisfies Record<HealthPolicyVersion, (appName: string) => string>;

/** The consent label of `version`, naming the product `appName`. */
export function healthConsentText(version: HealthPolicyVersion, appName: string): string {
  return HEALTH_CONSENT_TEXT[version](appName);
}

/** Whether this build has the text of `version`: the API may publish one after an app was built. */
export function isKnownHealthPolicyVersion(version: string): version is HealthPolicyVersion {
  return Object.hasOwn(HEALTH_CONSENT_TEXT, version);
}
