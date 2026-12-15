/**
 * Audience of a session (D34, D37, D51): the web front (divers, cookie), the admin back office
 * (staff, its own cookie) or the mobile app (divers, `Authorization: Bearer` token, never a
 * cookie). Stored as `text` + `CHECK` (`ck_sessions__audience`), same values.
 */
export const SESSION_AUDIENCES = ['web', 'admin', 'mobile'] as const;
export type SessionAudience = (typeof SESSION_AUDIENCES)[number];

/**
 * The audiences carried by a session cookie (D34). The mobile one has no cookie (D51): its token
 * travels in the `Authorization` header, so it has no cookie name and is never written to a
 * response.
 */
export type CookieAudience = Exclude<SessionAudience, 'mobile'>;

/**
 * The audiences a non-admin route serves (D52): both by default, `@Audiences(...)` narrows to one.
 * The admin audience is chosen by the path alone (`/api/admin/*`), never by a decorator.
 */
export type DiverAudience = Exclude<SessionAudience, 'admin'>;
