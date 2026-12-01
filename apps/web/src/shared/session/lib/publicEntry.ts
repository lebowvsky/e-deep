import { matchPath, redirect, type LoaderFunctionArgs } from 'react-router';
import { loadRegistrationOpen } from './loadRegistrationOpen';
import type { SessionLoaderDependencies } from './loadSession';
import {
  PUBLIC_SESSION_PROBE_TIMEOUT_MS,
  redirectIfAuthenticated,
} from './redirectIfAuthenticated';
import { LOGIN_PATH, SIGNUP_PATH } from './sessionPaths';

/**
 * Loader of the public entry (`/`, `/login`, `/signup`): a signed-in diver goes on
 * (`redirectIfAuthenticated`); for a visitor, whether the sign-up is open is loaded (D75), so that
 * the page renders it at once, and `/signup` goes to `/login` (`next` kept) while it is closed.
 *
 * After the session check, not along with it: without a session, that check clears the whole query
 * cache, the sign-up status with it.
 */
export function publicEntryLoader(dependencies: SessionLoaderDependencies) {
  const redirectSignedIn = redirectIfAuthenticated(dependencies);
  return async ({ request }: Pick<LoaderFunctionArgs, 'request'>): Promise<Response | null> => {
    const redirection = await redirectSignedIn({ request });
    if (redirection !== null) return redirection;
    const open = await loadRegistrationOpen(dependencies, {
      timeoutMs: PUBLIC_SESSION_PROBE_TIMEOUT_MS,
    });
    const url = new URL(request.url);
    return !open && matchPath(SIGNUP_PATH, url.pathname) !== null
      ? redirect(`${LOGIN_PATH}${url.search}`)
      : null;
  };
}
