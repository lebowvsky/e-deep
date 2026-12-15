import type { NextPolicy } from '@e-deep/client/session';

/** Where a signed-in staff member lands by default, and when `next` is refused. */
export const DEFAULT_NEXT = '/';

export const LOGIN_PATH = '/login';
export const LOGOUT_PATH = '/logout';
export const FORBIDDEN_PATH = '/forbidden';

/** The `next` the admin accepts after signing in (`safeNext`): never a session page. */
export const NEXT_POLICY: NextPolicy = {
  defaultNext: DEFAULT_NEXT,
  refusedPages: [LOGIN_PATH, LOGOUT_PATH, FORBIDDEN_PATH],
};

/** `/login?next=<path>`: back to `next` once signed in (`safeNext` checks it on the way back). */
export function loginPath(next: string): string {
  return next === DEFAULT_NEXT
    ? LOGIN_PATH
    : `${LOGIN_PATH}?${new URLSearchParams({ next }).toString()}`;
}

/** Path, query and hash of a URL: the `next` of the page being left. */
export function pathOf(url: string | URL): string {
  const { pathname, search, hash } = new URL(url);
  return `${pathname}${search}${hash}`;
}
