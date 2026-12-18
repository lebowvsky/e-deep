import type { SessionAudience } from '../../src/modules/auth/session-audiences';

/**
 * Who may call a route: `'public'` (no credential read, `@Public()`), or the session audiences
 * that `allowedAudiencesOf` must give it (D37, D52).
 */
export type RouteAudience = 'public' | readonly SessionAudience[];

const WEB = ['web'] as const;
const MOBILE = ['mobile'] as const;
const SHARED = ['web', 'mobile'] as const;
const ADMIN = ['admin'] as const;

/**
 * Written by hand from docs/plans/mobile-foundations.md §2.2, never generated from the code: the
 * route inventory compares it both ways with the audiences the real Nest metadata gives
 * (`route-inventory.e2e-spec.ts`), and the authorization matrix derives every expected outcome
 * from it (`authorization-matrix.db-spec.ts`). Changing a route's audience means changing it
 * here, on purpose.
 *
 * The rule: the reads are shared by the web and the mobile app; every online write is the web's
 * (the app writes through the sync), except the account's own life (`logout-all`, re-consent,
 * deletion), shared, and the mobile sign-out and synchronisation, the app's only. `GET /api/dashboard` stays web-only.
 */
export const ROUTE_AUDIENCES: Readonly<Record<string, RouteAudience>> = Object.freeze({
  // Public: no credential yet (sign-up, sign-in, sign-out, references).
  'GET /api/auth/registration': 'public',
  'GET /api/certification-levels': 'public',
  'GET /api/health': 'public',
  'POST /api/admin/auth/login': 'public',
  'POST /api/admin/auth/logout': 'public',
  'POST /api/auth/login': 'public',
  'POST /api/auth/logout': 'public',
  'POST /api/auth/register': 'public',
  'POST /api/mobile/auth/login': 'public',

  // The back office: its path alone gives the admin audience.
  'GET /api/admin/me': ADMIN,

  // The mobile app's own sign-out.
  'POST /api/mobile/auth/logout': MOBILE,

  // The offline synchronisation (D54): the app's only.
  'GET /api/sync/pull': MOBILE,
  'POST /api/sync/push': MOBILE,

  // The account: read, re-consent, sign out everywhere, delete — shared.
  'GET /api/me': SHARED,
  'POST /api/me/consents': SHARED,
  'DELETE /api/me': SHARED,
  'POST /api/auth/logout-all': SHARED,
  // The account's other writes are the web's.
  'POST /api/me/onboarding': WEB,
  'PUT /api/me/password': WEB,

  // The dive log: reads shared, writes web-only; the dashboard web-only.
  'GET /api/dashboard': WEB,
  'GET /api/dives': SHARED,
  'GET /api/dives/:id': SHARED,
  'POST /api/dives': WEB,
  'PUT /api/dives/:id': WEB,
  'DELETE /api/dives/:id': WEB,
  'GET /api/sites': SHARED,
  'GET /api/sites/:id': SHARED,
  'POST /api/sites': WEB,
  'PUT /api/sites/:id': WEB,
  'POST /api/sites/:id/merge': WEB,
  'DELETE /api/sites/:id': WEB,

  // Connections (D77): reads shared, writes web-only.
  'GET /api/me/invite-code': SHARED,
  'POST /api/me/invite-code/rotate': WEB,
  'PUT /api/me/handle': WEB,
  'GET /api/invites/:token': SHARED,
  'POST /api/invites/:token/accept': WEB,
  'GET /api/divers/search': SHARED,
  'GET /api/connections': SHARED,
  'POST /api/connections/requests': WEB,
  'POST /api/connections/:diverId/accept': WEB,
  'DELETE /api/connections/:diverId': WEB,
  'POST /api/connections/:diverId/contact': WEB,
  'GET /api/blocks': SHARED,
  'POST /api/blocks': WEB,
  'DELETE /api/blocks/:diverId': WEB,

  // Proposals (D80), the bell (D81), contacts (D83).
  'GET /api/shares': SHARED,
  'GET /api/shares/:id': SHARED,
  'POST /api/shares/:id/decline': WEB,
  'GET /api/notifications/count': SHARED,
  'GET /api/buddies': SHARED,
  'PUT /api/buddies/:id/link': WEB,
});

/** The entry of `key`; throws for a route the table does not know. */
export function routeAudienceOf(key: string): RouteAudience {
  const audience = ROUTE_AUDIENCES[key];
  if (audience === undefined) {
    throw new Error(`No ROUTE_AUDIENCES entry for ${key}`);
  }
  return audience;
}
