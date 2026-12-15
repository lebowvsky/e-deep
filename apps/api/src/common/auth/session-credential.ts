import type { CookieAudience } from '../../modules/auth/session-audiences';
import { readCookieValues } from './session-cookie';

/**
 * Prefix of a mobile session token (D51), so that secret scanners spot a leaked one.
 *
 * The app receives `edm_` + the same 32-byte base64url token as a web cookie (`SessionService`),
 * and the stored hash is the one of the token **without** the prefix, exactly as on the web. The
 * prefix only exists on the wire: `mobileToken` adds it when issuing (mobile login), the Bearer
 * pattern below strips it when reading, and nothing else knows it.
 */
export const MOBILE_TOKEN_PREFIX = 'edm_';

/** The value handed to the app for a session token (`IssuedSession.token`): prefix + token. */
export function mobileToken(sessionToken: string): string {
  return `${MOBILE_TOKEN_PREFIX}${sessionToken}`;
}

/**
 * The only accepted `Authorization` value (D51, D52): the `Bearer` scheme exactly (case and single
 * space included), the prefix, then 43 base64url characters (32 bytes, no padding), nothing else.
 * Stricter than RFC 9110 on purpose: a single form leaves nothing to normalise. (The prefix holds
 * no regular expression metacharacter.)
 */
const BEARER_PATTERN = new RegExp(`^Bearer ${MOBILE_TOKEN_PREFIX}([A-Za-z0-9_-]{43})$`);

/**
 * The session credential of a request, before any lookup:
 * - `none`: no credential of the expected kind (an anonymous request: `401` on a session route);
 * - `cookie`: exactly one distinct token in the session cookie of `audience`;
 * - `bearer`: a well-formed mobile token, the prefix stripped;
 * - `invalid`: a credential that must not be guessed at (malformed `Authorization`, several values,
 *   a session cookie next to it, several distinct cookie tokens): `401` without any lookup.
 */
export type SessionCredential =
  | { readonly kind: 'none' }
  | { readonly kind: 'cookie'; readonly audience: CookieAudience; readonly token: string }
  | { readonly kind: 'bearer'; readonly token: string }
  | { readonly kind: 'invalid' };

/** The headers a credential is read from; `authorization` with every value it was sent with. */
export interface CredentialHeaders {
  /** `IncomingMessage.headersDistinct.authorization`: Node keeps only the first in `headers`. */
  readonly authorization: readonly string[] | undefined;
  readonly cookie: string | undefined;
}

/** The session cookie names in use (`SESSION_COOKIE_SECURE` picks the variant). */
export type SessionCookieNames = Readonly<Record<CookieAudience, string>>;

const NONE: SessionCredential = { kind: 'none' };
const INVALID: SessionCredential = { kind: 'invalid' };

/** True when the request carries a cookie of one of our session names, whatever its value. */
export function hasSessionCookie(cookie: string | undefined, names: SessionCookieNames): boolean {
  return Object.values(names).some((name) => readCookieValues(cookie, name).length > 0);
}

/** True when the request carries an `Authorization` header, even empty or malformed. */
export function hasAuthorization(authorization: readonly string[] | undefined): boolean {
  return authorization !== undefined && authorization.length > 0;
}

/**
 * The credential of a request on a route whose cookie audience is `cookieAudience` (the admin one
 * on `/api/admin/*`, the web one elsewhere). An `Authorization` header switches to Bearer mode:
 * other cookies are then ignored, but any session cookie (web or admin) makes the request
 * `invalid` (D52), so that a browser holding a cookie cannot add a Bearer to dodge the
 * `OriginGuard`. Pure: never logs, never throws.
 */
export function readSessionCredential(
  headers: CredentialHeaders,
  names: SessionCookieNames,
  cookieAudience: CookieAudience,
): SessionCredential {
  if (hasAuthorization(headers.authorization)) {
    return hasSessionCookie(headers.cookie, names) ? INVALID : bearerOf(headers.authorization);
  }
  const tokens = new Set(
    readCookieValues(headers.cookie, names[cookieAudience]).filter((value) => value !== ''),
  );
  if (tokens.size === 0) {
    return NONE;
  }
  // An ambiguous identity is no identity: two different tokens are none of them.
  const [token] = tokens;
  return tokens.size === 1 && token !== undefined
    ? { kind: 'cookie', audience: cookieAudience, token }
    : INVALID;
}

function bearerOf(values: readonly string[] | undefined): SessionCredential {
  if (values?.length !== 1) {
    return INVALID;
  }
  const token = BEARER_PATTERN.exec(values[0] ?? '')?.[1];
  return token === undefined ? INVALID : { kind: 'bearer', token };
}
