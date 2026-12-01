import { randomBytes } from 'node:crypto';
import {
  inviteTokenHash,
  inviteTokenOf,
  isInviteTokenShaped,
  parseInviteTokenKey,
} from './invite-token';

const DIVER = '01900000-0000-7000-8000-00000000000a';

describe('invitation token (D-49)', () => {
  const key = randomBytes(32);

  it('is a base64url HMAC: 43 characters, the same for the same diver and version', () => {
    const token = inviteTokenOf(key, DIVER, 1);

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isInviteTokenShaped(token)).toBe(true);
    expect(inviteTokenOf(key, DIVER.toUpperCase(), 1)).toBe(token);
  });

  it('changes with the version, the diver and the key', () => {
    const token = inviteTokenOf(key, DIVER, 1);

    expect(inviteTokenOf(key, DIVER, 2)).not.toBe(token);
    expect(inviteTokenOf(key, '01900000-0000-7000-8000-00000000000b', 1)).not.toBe(token);
    expect(inviteTokenOf(randomBytes(32), DIVER, 1)).not.toBe(token);
  });

  it('is stored as a 32-byte SHA-256 that does not contain it', () => {
    const token = inviteTokenOf(key, DIVER, 1);
    const hash = inviteTokenHash(token);

    expect(hash).toHaveLength(32);
    expect(hash.toString('base64url')).not.toBe(token);
  });

  it.each([
    '',
    'short',
    'A'.repeat(42),
    'A'.repeat(44),
    `${'A'.repeat(42)}=`,
    `${'A'.repeat(42)}/`,
  ])('is not shaped like %p', (value) => {
    expect(isInviteTokenShaped(value)).toBe(false);
  });
});

describe('parseInviteTokenKey', () => {
  it('accepts the canonical base64 of at least 32 bytes', () => {
    const key = randomBytes(48);

    expect(parseInviteTokenKey(key.toString('base64'))).toEqual(key);
  });

  it.each([
    ['16 bytes', randomBytes(16).toString('base64')],
    ['base64url', Buffer.alloc(32, 0xfb).toString('base64url')],
    ['empty', ''],
  ])('refuses %s', (_case, value) => {
    expect(parseInviteTokenKey(value)).toBeNull();
  });
});
