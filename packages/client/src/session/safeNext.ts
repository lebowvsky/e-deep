import { parseUrl } from '../platform';

/** Longer than any real path of an app: refused rather than carried around. */
export const MAX_NEXT_LENGTH = 2048;

/** What an app accepts as the `next` of `/login?next=…`. */
export interface NextPolicy {
  /** Where a signed-in user lands by default, and when `next` is refused. */
  readonly defaultNext: string;
  /**
   * Pages that are never a destination after signing in, each with its sub-paths: the auth pages
   * themselves (a loop at best, a sign-out at worst with `/logout`), and pages the session status
   * alone decides (the web's onboarding pages), never a link.
   */
  readonly refusedPages: readonly string[];
}

/** Origin the candidate is resolved against: reserved, so no real host can ever match it. */
const PROBE_ORIGIN = 'http://next.invalid';

/** C0 controls and DEL: invisible, and stripped or reinterpreted by URL parsers. */
const hasControlChar = (value: string) =>
  Array.from(value).some((char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });

const isRefusedPage = (pathname: string, refusedPages: readonly string[]) =>
  refusedPages.some((page) => pathname === page || pathname.startsWith(`${page}/`));

/**
 * The `next` of `/login?next=…` when it is a page of the app, normalised (`pathname + search +
 * hash` of the resolved URL); `policy.defaultNext` otherwise (open redirect, D41).
 *
 * Refused: anything not starting with a single `/` (absolute URLs, `//host`, `/\host`, which
 * browsers read as `//host`), any backslash or control character (the URL parser strips tabs and
 * newlines, so `/<tab>/host` would become `//host`), a value longer than `MAX_NEXT_LENGTH`, what
 * leaves the origin once resolved, a path that normalises to `//…` (`/.//host`, `/a/..//host`),
 * and the refused pages of the policy.
 */
export function safeNext(value: string | null | undefined, policy: NextPolicy): string {
  const { defaultNext, refusedPages } = policy;
  if (!value?.startsWith('/') || value.startsWith('//') || value.length > MAX_NEXT_LENGTH) {
    return defaultNext;
  }
  if (hasControlChar(value) || value.includes('\\')) return defaultNext;
  const { origin, pathname, search, hash } = parseUrl(value, PROBE_ORIGIN);
  if (
    origin !== PROBE_ORIGIN ||
    pathname.startsWith('//') ||
    isRefusedPage(pathname, refusedPages)
  ) {
    return defaultNext;
  }
  return `${pathname}${search}${hash}`;
}
