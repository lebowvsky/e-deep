// Query keys of the routes read here, as `readonly` tuples: each app wraps them in its own
// `queryOptions` (TanStack Query stays out of the package, D47).

/** Query keys of the dive log: `all` invalidates everything the dive pages cache. */
export const divesKeys = {
  /**
   * Root key of the dives: log and details. The writes on the sites invalidate it (a site renamed
   * or merged changes the site of its dives).
   */
  all: ['dives'] as const,
  /**
   * Key of the log (`GET /dives`), under `all`, so that invalidating the dives also refreshes what
   * the sites read from the log.
   */
  log: () => [...divesKeys.all, 'log'] as const,
  detail: (id: string) => [...divesKeys.all, 'detail', id] as const,
};

/** Query keys of the sites: `all` invalidates everything they cache (not the dive log). */
export const sitesKeys = {
  all: ['sites'] as const,
  /** `GET /api/sites`. */
  list: () => [...sitesKeys.all, 'list'] as const,
};

/**
 * Query keys of the dashboard (`GET /dashboard`): shared with the writes on the sites and the
 * dives, which mark it stale.
 */
export const dashboardKeys = {
  all: ['dashboard'] as const,
};
