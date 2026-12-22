/** `edm_` + 43 base64url characters (32 random bytes), the only token the API accepts (D51). */
const SESSION_TOKEN_FORMAT = /^edm_[A-Za-z0-9_-]{43}$/;

export function isSessionToken(value: string): boolean {
  return SESSION_TOKEN_FORMAT.test(value);
}
