import type { AccountRole } from '@e-deep/shared';
import type { Account } from '../accounts/account.entity';

/**
 * What a sign-in or a sign-up hands to its caller (the controllers build `MeResponse` from it): never the
 * entity, which carries the password hash (and a stale one after a rehash).
 */
export interface AuthenticatedAccount {
  readonly id: string;
  readonly email: string;
  readonly role: AccountRole;
  /** `null` for a staff account (D36). */
  readonly diverId: string | null;
}

export function toAuthenticatedAccount({
  id,
  email,
  role,
  diverId,
}: Account): AuthenticatedAccount {
  return { id, email, role, diverId };
}

/**
 * The diver of a web or mobile sign-in, or of a sign-up: always a diver's account, the services
 * refuse any other role. Unreachable otherwise, but never answer a staff account as a diver.
 */
export function diverIdOf(account: AuthenticatedAccount): string {
  if (account.diverId === null) {
    throw new Error('Diver session opened for an account without a diver');
  }
  return account.diverId;
}
