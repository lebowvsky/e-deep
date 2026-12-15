import { isArrayOf, isRecord, isString } from '../guards/guards';
import { runtimeTimers, type AbortControllerLike, type AbortSignalLike } from '../platform';

/** Runtime check that turns an unknown response body into a typed value. */
export type TypeGuard<T> = (value: unknown) => value is T;

export type ApiErrorKind = 'network' | 'timeout' | 'http' | 'invalid-response';

/** Path of a field in the request body (`participation.maxDepthM`) → codes of its constraints. */
export type ApiFieldErrorCodes = Record<string, string[]>;

export interface ApiErrorOptions {
  status?: number | undefined;
  /** Business code of the error body (`identifier-conflict`), when the API sent one. */
  code?: string | undefined;
  /** Per-field codes of a `validation-failed` body. */
  fieldErrors?: ApiFieldErrorCodes | undefined;
  /** Seconds to wait before trying again (`Retry-After` of a `429 too-many-attempts`). */
  retryAfterS?: number | undefined;
  cause?: unknown;
}

/** Expected failure of an API call, safe to describe to the user. */
export class ApiError extends Error {
  override readonly name = 'ApiError';
  readonly kind: ApiErrorKind;
  /** HTTP status, only for `http` errors. */
  readonly status: number | undefined;
  /** Only for `http` errors whose body carries one. */
  readonly code: string | undefined;
  /** Only for `http` errors whose body carries them. */
  readonly fieldErrors: ApiFieldErrorCodes | undefined;
  /** Only for `http` errors whose response carries a readable `Retry-After`. */
  readonly retryAfterS: number | undefined;

  constructor(kind: ApiErrorKind, message: string, options: ApiErrorOptions = {}) {
    super(message, { cause: options.cause });
    this.kind = kind;
    this.status = options.status;
    this.code = options.code;
    this.fieldErrors = options.fieldErrors;
    this.retryAfterS = options.retryAfterS;
  }
}

/** An `http` error of `status`, with `code` in its body when one is given. */
export function isApiHttpError(error: unknown, status: number, code?: string): error is ApiError {
  return (
    error instanceof ApiError &&
    error.kind === 'http' &&
    error.status === status &&
    (code === undefined || error.code === code)
  );
}

/** What a `401` / `403` tells about the session: signed out, or a role that is not enough. */
export type SessionEvent = 'unauthenticated' | 'forbidden';

export interface RequestOptions {
  /** Lets the caller cancel the request (e.g. on unmount, or a navigation interrupted). */
  signal?: AbortSignalLike | undefined;
}

export interface DeleteOptions extends RequestOptions {
  /** A JSON body, for the rare deletions that need one (the password of `DELETE /api/me`). */
  body?: unknown;
}

export interface ApiClient {
  get<T>(path: string, guard: TypeGuard<T>, options?: RequestOptions): Promise<T>;
  /** Sends `body` as JSON. */
  post<T>(path: string, body: unknown, guard: TypeGuard<T>, options?: RequestOptions): Promise<T>;
  /** Sends `body` as JSON. */
  put<T>(path: string, body: unknown, guard: TypeGuard<T>, options?: RequestOptions): Promise<T>;
  /** Sends `body` as JSON (none when `undefined`) and expects an empty answer (`204`). */
  postNoContent(path: string, body?: unknown, options?: RequestOptions): Promise<void>;
  /** Sends `body` as JSON and expects an empty answer (`204`). */
  putNoContent(path: string, body: unknown, options?: RequestOptions): Promise<void>;
  /** Expects an empty answer (`204`): any body is ignored. `body`: sent as JSON (`DELETE /me`). */
  delete(path: string, options?: DeleteOptions): Promise<void>;
}

/**
 * How the client proves the session (D48): the cookie of the front's own origin (web, admin, D34),
 * or an opaque token in `Authorization` with no cookie at all (mobile, D51).
 */
export type ApiAuth = { kind: 'same-origin-cookie' } | { kind: 'bearer'; token: string };

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** The `init` the client gives `fetch`: a subset of the browser's `RequestInit`. */
export interface FetchInit<Signal extends AbortSignalLike> {
  method: HttpMethod;
  headers: Record<string, string>;
  body?: string;
  credentials: 'same-origin' | 'omit';
  signal: Signal;
}

/** The members of a `fetch` response the client reads. */
export interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}

/** The runtime's `fetch`, as the client calls it. */
export type FetchLike<Signal extends AbortSignalLike> = (
  url: string,
  init: FetchInit<Signal>,
) => Promise<FetchResponse>;

export interface ApiClientConfig<Signal extends AbortSignalLike> {
  /** Absolute http(s) URL of the API (`https://edeep-diving.com/api`). */
  baseUrl: string;
  auth: ApiAuth;
  /**
   * The runtime's `fetch`, injected (D48). Wrap it in an arrow (`(url, init) => fetch(url, init)`):
   * a browser refuses a `fetch` called as a method of another object.
   */
  fetch: FetchLike<Signal>;
  /** A new `AbortController` of the runtime, whose signal its `fetch` accepts. */
  createAbortController: () => AbortControllerLike<Signal>;
  /** Maximum duration of a request before it fails with a `timeout` error. */
  timeoutMs?: number;
  /**
   * Called on any `401` / `403`, before the call rejects. The call is never retried. Left out by
   * the clients that handle these statuses themselves (session loaders, login forms, the web's
   * query cache).
   */
  onSessionError?: (event: SessionEvent) => void;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/** An absolute http(s) URL, without query nor fragment: the only base the client accepts. */
const BASE_URL = /^https?:\/\/[^/?#\s]+(?:\/[^?#\s]*)?$/i;

/** What an error body may tell (D-26); anything else in it is ignored. */
interface ApiErrorBody {
  code?: string;
  fieldErrors?: ApiFieldErrorCodes;
}

const isFieldErrorCodes = (value: unknown): value is ApiFieldErrorCodes =>
  isRecord(value) && Object.values(value).every(isArrayOf(isString));

function readErrorBody(value: unknown): ApiErrorBody {
  if (!isRecord(value)) return {};
  return {
    ...(isString(value.code) ? { code: value.code } : {}),
    ...(isFieldErrorCodes(value.fieldErrors) ? { fieldErrors: value.fieldErrors } : {}),
  };
}

/** Longest wait taken from `Retry-After`: a broken or hostile value never locks the form for long. */
export const MAX_RETRY_AFTER_S = 3600;

/** `delta-seconds`, or an IMF-fixdate (`Sun, 06 Nov 1994 08:49:37 GMT`), RFC 9110 §10.2.3. */
const DELTA_SECONDS = /^\d{1,10}$/;
const IMF_FIXDATE =
  /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4} \d{2}:\d{2}:\d{2} GMT$/;

/**
 * `Retry-After` in seconds, at most `MAX_RETRY_AFTER_S`: a delay (`120`) or an IMF-fixdate; a date
 * already past gives `0`. `undefined` when absent or in any other form (obsolete date formats
 * included).
 */
export function parseRetryAfter(
  value: string | null,
  now: number = Date.now(),
): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  let seconds: number;
  if (DELTA_SECONDS.test(trimmed)) {
    seconds = Number(trimmed);
  } else if (IMF_FIXDATE.test(trimmed)) {
    const date = Date.parse(trimmed);
    if (Number.isNaN(date)) return undefined;
    seconds = Math.max(0, Math.ceil((date - now) / 1000));
  } else {
    return undefined;
  }
  return Math.min(seconds, MAX_RETRY_AFTER_S);
}

function retryAfterOf(response: FetchResponse): { retryAfterS?: number } {
  const retryAfterS = parseRetryAfter(response.headers.get('Retry-After'));
  return retryAfterS === undefined ? {} : { retryAfterS };
}

/** The JSON body of a failed response, `undefined` when there is none or it is not JSON. */
async function errorBodyOf(response: FetchResponse): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    // An error page of a proxy, an empty body: the status alone describes the failure.
    return undefined;
  }
}

const SESSION_EVENTS: Partial<Record<number, SessionEvent>> = {
  401: 'unauthenticated',
  403: 'forbidden',
};

/** A `.` or `..` segment, plain or percent-encoded: `fetch` resolves it, out of the API path. */
const DOT_SEGMENT = /^(?:\.|%2e){1,2}$/i;

/**
 * Refuses a path with a dot segment: `dives/${encodeURIComponent('..')}/x` would reach `/api/x`,
 * since `fetch` normalizes `..` (and `\`, a separator for http URLs). A programming error, not an
 * API failure: the path is never repeated, it may carry an identifier.
 */
function assertNoDotSegment(path: string): void {
  const pathname = path.split(/[?#]/, 1)[0] ?? '';
  if (pathname.split(/[/\\]/).some((segment) => DOT_SEGMENT.test(segment))) {
    throw new Error('An API path must not contain a "." or ".." segment.');
  }
}

/** The request path without its query string: what an error message may name. */
const pathnameOf = (path: string): string => `/${path.split(/[?#]/, 1)[0] ?? ''}`;

/**
 * Minimal JSON client over an injected `fetch`: timeout, the session (cookie or Bearer), HTTP
 * errors (with the code, field errors and `Retry-After` of their response) and body validation
 * at the boundary.
 *
 * @throws Error when `baseUrl` is not an absolute http(s) URL.
 */
export function createApiClient<Signal extends AbortSignalLike>({
  baseUrl,
  auth,
  fetch,
  createAbortController,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  onSessionError,
}: ApiClientConfig<Signal>): ApiClient {
  if (!BASE_URL.test(baseUrl)) {
    // The value is never repeated: it comes from the configuration.
    throw new Error('The API base URL must be an absolute http(s) URL.');
  }
  // A path is appended to the base, never resolved against it, and has no dot segment
  // (`assertNoDotSegment`): no path can leave the API.
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const authHeaders: Record<string, string> =
    auth.kind === 'bearer' ? { Authorization: `Bearer ${auth.token}` } : {};
  // The cookie of the front's origin (D33, D34), or none at all next to a Bearer (D52).
  const credentials = auth.kind === 'bearer' ? 'omit' : 'same-origin';

  function initOf(method: HttpMethod, body: unknown, signal: Signal): FetchInit<Signal> {
    const headers = { Accept: 'application/json', ...authHeaders };
    return body === undefined
      ? { method, headers, credentials, signal }
      : {
          method,
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          credentials,
          signal,
        };
  }

  /**
   * Sends the request and settles the failures (timeout, network, HTTP status); `read` turns the
   * successful response into the result, before the timer stops.
   */
  async function send<T>(
    method: HttpMethod,
    path: string,
    read: (response: FetchResponse, path: string) => Promise<T>,
    { body, signal: callerSignal }: RequestOptions & { body?: unknown } = {},
  ): Promise<T> {
    const relativePath = path.replace(/^\/+/, '');
    assertNoDotSegment(relativePath);
    const timers = runtimeTimers();
    // One controller aborts the request, for the timeout as for the caller: `AbortSignal.any` is
    // not available everywhere (Hermes).
    const controller = createAbortController();
    let timedOut = false;
    const timer = timers.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    // The caller's reason goes with the abort, as `AbortSignal.any` would carry it.
    const abortForCaller = () => controller.abort(callerSignal?.reason);
    if (callerSignal?.aborted) abortForCaller();
    else callerSignal?.addEventListener('abort', abortForCaller);

    try {
      let response: FetchResponse;
      try {
        response = await fetch(`${base}${relativePath}`, initOf(method, body, controller.signal));
      } catch (error) {
        if (timedOut) {
          throw new ApiError('timeout', `The API did not answer within ${timeoutMs} ms.`, {
            cause: error,
          });
        }
        if (callerSignal?.aborted) {
          // Cancelled by the caller: not an API failure, propagate the AbortError untouched.
          throw error;
        }
        throw new ApiError('network', 'The API is unreachable.', { cause: error });
      }

      if (!response.ok) {
        const error = new ApiError('http', `The API answered with HTTP ${response.status}.`, {
          status: response.status,
          ...readErrorBody(await errorBodyOf(response)),
          ...retryAfterOf(response),
        });
        const sessionEvent = SESSION_EVENTS[response.status];
        if (sessionEvent !== undefined) onSessionError?.(sessionEvent);
        throw error;
      }

      return await read(response, relativePath);
    } finally {
      timers.clearTimeout(timer);
      callerSignal?.removeEventListener('abort', abortForCaller);
    }
  }

  /** The JSON body of a successful response, checked by `guard`. */
  const readBody =
    <T>(guard: TypeGuard<T>) =>
    async (response: FetchResponse, path: string): Promise<T> => {
      let data: unknown;
      try {
        data = await response.json();
      } catch (error) {
        throw new ApiError('invalid-response', 'The API answered with invalid JSON.', {
          cause: error,
        });
      }

      if (!guard(data)) {
        throw new ApiError(
          'invalid-response',
          `Unexpected response shape for ${pathnameOf(path)}.`,
        );
      }
      return data;
    };

  const ignoreBody = () => Promise.resolve();

  return {
    get: (path, guard, options) => send('GET', path, readBody(guard), options),
    post: (path, body, guard, options) => send('POST', path, readBody(guard), { ...options, body }),
    put: (path, body, guard, options) => send('PUT', path, readBody(guard), { ...options, body }),
    postNoContent: (path, body, options) =>
      send('POST', path, ignoreBody, body === undefined ? options : { ...options, body }),
    putNoContent: (path, body, options) => send('PUT', path, ignoreBody, { ...options, body }),
    delete: (path, options) => send('DELETE', path, ignoreBody, options),
  };
}
