import type { AccountRole } from '@e-deep/shared';
import { ACCOUNT_ROLES } from '../accounts/account-lists';
import { roleMatchesAudience } from './audience-roles';
import { SESSION_AUDIENCES, type SessionAudience } from './session-audiences';

/** Typed as a full record: a new audience or role does not compile until it is decided here. */
const EXPECTED: Record<SessionAudience, Record<AccountRole, boolean>> = {
  web: { diver: true, support: false, admin: false },
  admin: { diver: false, support: true, admin: true },
  mobile: { diver: true, support: false, admin: false },
};

const MATRIX = SESSION_AUDIENCES.flatMap((audience) =>
  ACCOUNT_ROLES.map((role) => [audience, role, EXPECTED[audience][role]] as const),
);

describe('roleMatchesAudience', () => {
  it.each(MATRIX)('%s × %s → %s', (audience, role, matches) => {
    expect(roleMatchesAudience(role, audience)).toBe(matches);
  });
});
