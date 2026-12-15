import type { AccountRole } from '@e-deep/shared';
import { STAFF_ROLES } from '../accounts/account-lists';
import type { SessionAudience } from './session-audiences';

/**
 * Roles an audience serves (D42, D51): divers on the web and on the mobile app, staff only on the
 * back office. Read both when a session is resolved (`SessionService`) and as the default of a
 * route without `@Roles` (`SessionGuard`), so the two cannot diverge.
 */
export const AUDIENCE_ROLES = {
  web: ['diver'],
  admin: STAFF_ROLES,
  mobile: ['diver'],
} as const satisfies Record<SessionAudience, readonly AccountRole[]>;

/** True when an account of `role` may hold a session of `audience`. */
export function roleMatchesAudience(role: AccountRole, audience: SessionAudience): boolean {
  const roles: readonly AccountRole[] = AUDIENCE_ROLES[audience];
  return roles.includes(role);
}
