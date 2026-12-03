/**
 * Query keys of the connections. The invitation holds its token in its key: it is removed from the
 * cache when the page is left (`useInvite`), never kept elsewhere.
 */
export const connectionsKeys = {
  all: ['connections'] as const,
  list: () => [...connectionsKeys.all, 'list'] as const,
  blocks: () => [...connectionsKeys.all, 'blocks'] as const,
  inviteCode: () => [...connectionsKeys.all, 'invite-code'] as const,
  searches: () => [...connectionsKeys.all, 'search'] as const,
  search: (handle: string) => [...connectionsKeys.searches(), handle] as const,
  invites: () => [...connectionsKeys.all, 'invite'] as const,
  invite: (token: string) => [...connectionsKeys.invites(), token] as const,
};
