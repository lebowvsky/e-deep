/** Injection token of the invitation settings (D78). */
export const INVITE_SETTINGS = Symbol('INVITE_SETTINGS');

export interface InviteSettings {
  /** HMAC key of the tokens, decoded from `INVITE_TOKEN_KEY`. Never logged. */
  readonly tokenKey: Buffer;
  /** `WEB_PUBLIC_URL`: the invitation link is `<webPublicUrl>/invite/<token>`. */
  readonly webPublicUrl: string;
}
