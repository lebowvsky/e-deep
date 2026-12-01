import { createHash, createHmac } from 'node:crypto';

/** Shortest accepted `INVITE_TOKEN_KEY`, in decoded bytes (D78). */
export const INVITE_TOKEN_KEY_MIN_BYTES = 32;

/** A token is the base64url (no padding) of a SHA-256 HMAC: 43 characters. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * The key of `INVITE_TOKEN_KEY`: canonical base64 of at least 32 bytes, or `null` when the value
 * is not one (never logged: only the variable name is reported).
 */
export function parseInviteTokenKey(value: string): Buffer | null {
  const key = Buffer.from(value, 'base64');
  const canonical = key.length >= INVITE_TOKEN_KEY_MIN_BYTES && key.toString('base64') === value;
  return canonical ? key : null;
}

/**
 * Token of an invitation code (D-49): `base64url(HMAC-SHA256(key, diverId || ':' || version))`.
 * Never stored: recomputed to show the QR again; a new version gives a new token.
 */
export function inviteTokenOf(key: Buffer, diverId: string, version: number): string {
  return createHmac('sha256', key)
    .update(`${diverId.toLowerCase()}:${version}`, 'utf8')
    .digest('base64url');
}

/** SHA-256 of a token: the only form stored (`diver_invite_codes.token_hash`). */
export function inviteTokenHash(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/** A string shaped like a token. Anything else is unknown, without reaching the database. */
export function isInviteTokenShaped(value: string): boolean {
  return TOKEN_PATTERN.test(value);
}
