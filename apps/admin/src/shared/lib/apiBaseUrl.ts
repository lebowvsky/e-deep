const ENV_FILE_HINT = 'Copy apps/admin/.env.example to apps/admin/.env and set it.';
/** The API path on the front's own origin (D34): the default, so no variable is needed at build. */
export const DEFAULT_API_BASE_URL = '/api';
const HTTP_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

/**
 * Validates `VITE_API_BASE_URL` and returns an absolute base URL for the API client. Missing or
 * empty, it defaults to `DEFAULT_API_BASE_URL` (`/api`): production builds need no variable.
 *
 * The API is served on the front's own origin (D34): a relative path such as `/api` is
 * forwarded by the Vite proxy in dev and preview, and by the reverse proxy in production.
 * The API client (`@e-deep/client/http`) appends each path to an absolute http(s) base without
 * query string or fragment, so a path is resolved against `origin`, an absolute http(s) URL is
 * normalized by the URL parser (surrounding spaces dropped), and a query or a fragment is refused.
 *
 * A path must resolve to `origin` itself: a protocol-relative value (`//host`, `/\host`, or
 * `/<tab>/host` since the URL parser strips tabs and newlines) would silently send every
 * request, cookies included, to another host. The origins are compared after resolution
 * rather than by inspecting characters, so no parser quirk can slip through.
 *
 * Error messages name the variable only, never its value (same rule as the API).
 *
 * @param value - Raw value of `VITE_API_BASE_URL` (optional).
 * @param origin - Origin the relative path is resolved against (`window.location.origin`).
 * @returns The absolute API base URL, normalized.
 * @throws Error when the value leaves the origin, is not an http(s) URL, or has a query or a
 *   fragment.
 */
export function parseApiBaseUrl(raw: string | undefined, origin: string): string {
  const value = raw === undefined || raw === '' ? DEFAULT_API_BASE_URL : raw;
  if (value.startsWith('/')) {
    const resolved = new URL(value, origin);
    if (resolved.origin !== new URL(origin).origin) {
      throw new Error('VITE_API_BASE_URL is a path that does not resolve to the front origin.');
    }
    return withoutQueryNorFragment(resolved);
  }
  if (URL.canParse(value)) {
    const url = new URL(value);
    if (HTTP_PROTOCOLS.has(url.protocol)) return withoutQueryNorFragment(url);
  }

  throw new Error(
    `VITE_API_BASE_URL is neither a path starting with / nor an absolute http(s) URL. ${ENV_FILE_HINT}`,
  );
}

/** The base as the API client takes it: the client appends paths, a query would end up first. */
function withoutQueryNorFragment(url: URL): string {
  if (url.search !== '' || url.hash !== '') {
    throw new Error('VITE_API_BASE_URL must not carry a query string or a fragment.');
  }
  return url.href;
}
