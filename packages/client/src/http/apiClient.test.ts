import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  createApiClient,
  isApiHttpError,
  parseRetryAfter,
  type ApiAuth,
  type ApiClientConfig,
  type FetchInit,
  type FetchResponse,
  type SessionEvent,
} from './apiClient';
import type { AbortControllerLike, AbortSignalLike } from '../platform';

const isNumberBody = (value: unknown): value is { value: number } =>
  typeof value === 'object' &&
  value !== null &&
  'value' in value &&
  typeof value.value === 'number';

/** A signal the tests can watch: the runtime's types are not available in this package. */
interface FakeSignal extends AbortSignalLike {
  aborted: boolean;
  reason?: unknown;
  listenerCount(): number;
}

function createFakeAbortController(): AbortControllerLike<FakeSignal> {
  const listeners = new Set<() => void>();
  const signal: FakeSignal = {
    aborted: false,
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
    listenerCount: () => listeners.size,
  };
  return {
    signal,
    abort(reason?: unknown) {
      if (signal.aborted) return;
      signal.aborted = true;
      signal.reason = reason;
      for (const listener of [...listeners]) listener();
    },
  };
}

interface FakeResponseOptions {
  status?: number;
  headers?: Record<string, string>;
}

/** A response whose body is `body` as JSON; `undefined` gives a body that is not JSON. */
function respond(body: unknown, { status = 200, headers = {} }: FakeResponseOptions = {}) {
  const lowerCased = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const response: FetchResponse = {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => lowerCased.get(name.toLowerCase()) ?? null },
    json: () =>
      body === undefined
        ? Promise.reject(new SyntaxError('Unexpected end of JSON input'))
        : Promise.resolve(body),
  };
  return response;
}

type FakeFetch = (url: string, init: FetchInit<FakeSignal>) => Promise<FetchResponse>;

function clientWith(
  implementation: FakeFetch,
  config: Partial<Omit<ApiClientConfig<FakeSignal>, 'fetch'>> = {},
) {
  const fetch = vi.fn<FakeFetch>(implementation);
  const client = createApiClient({
    baseUrl: 'http://api.test/api',
    auth: { kind: 'same-origin-cookie' },
    createAbortController: createFakeAbortController,
    ...config,
    fetch,
  });
  /** The `init` of the first call. */
  const initOf = (): FetchInit<FakeSignal> => {
    const init = fetch.mock.calls[0]?.[1];
    if (!init) throw new Error('fetch was not called');
    return init;
  };
  return { client, fetch, initOf };
}

const answer = (body: unknown, options?: FakeResponseOptions) => () =>
  Promise.resolve(respond(body, options));
const noContent = () => Promise.resolve(respond(undefined, { status: 204 }));

/** Never answers: only an abort (timeout or caller) settles the request, as with `fetch`. */
const hang: FakeFetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    if (init.signal.aborted) reject(new Error('Aborted'));
    init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
  });

describe('createApiClient', () => {
  it('appends the path to the base URL and returns the validated body', async () => {
    const { client, fetch } = clientWith(answer({ value: 42 }));

    await expect(client.get('/numbers', isNumberBody)).resolves.toEqual({ value: 42 });
    expect(fetch.mock.calls[0]?.[0]).toBe('http://api.test/api/numbers');
  });

  it('keeps a path that looks like a URL under the base', async () => {
    const { client, fetch } = clientWith(answer({ value: 1 }));

    await client.get('//evil.test/x', isNumberBody);
    expect(fetch.mock.calls[0]?.[0]).toBe('http://api.test/api/evil.test/x');
  });

  it.each([
    'dives/..',
    'dives/../admin',
    './dives',
    'dives/%2e%2e/admin',
    'dives/.%2E/admin',
    'dives/%2e',
    'dives\\..\\admin',
  ])('refuses the dot segments of %j before any request', async (path) => {
    const { client, fetch } = clientWith(answer({ value: 1 }));

    await expect(client.get(path, isNumberBody)).rejects.toThrow(
      'An API path must not contain a "." or ".." segment.',
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it('accepts dots inside a segment and in the query string', async () => {
    const { client, fetch } = clientWith(answer({ value: 1 }));

    await client.get('files/a..b/.hidden?next=../x', isNumberBody);
    expect(fetch.mock.calls[0]?.[0]).toBe('http://api.test/api/files/a..b/.hidden?next=../x');
  });

  it.each(['/api', 'api.test/api', 'ftp://api.test', 'http://api.test/api?x=1', ''])(
    'refuses the base URL %j',
    (baseUrl) => {
      expect(() =>
        createApiClient({
          baseUrl,
          auth: { kind: 'same-origin-cookie' },
          fetch: noContent,
          createAbortController: createFakeAbortController,
        }),
      ).toThrow('The API base URL must be an absolute http(s) URL.');
    },
  );

  it('rejects with an http ApiError on a non-2xx status', async () => {
    const { client } = clientWith(answer(undefined, { status: 503 }));

    await expect(client.get('numbers', isNumberBody)).rejects.toMatchObject({
      kind: 'http',
      status: 503,
    });
  });

  it('rejects with an invalid-response ApiError when the body fails the guard', async () => {
    const { client } = clientWith(answer({ value: 'nope' }));

    await expect(client.get('numbers?handle=someone', isNumberBody)).rejects.toMatchObject({
      kind: 'invalid-response',
      // The query string may carry a personal value: it never reaches the message.
      message: 'Unexpected response shape for /numbers.',
    });
  });

  it('rejects with an invalid-response ApiError when the body is not JSON', async () => {
    const { client } = clientWith(answer(undefined));

    await expect(client.get('numbers', isNumberBody)).rejects.toMatchObject({
      kind: 'invalid-response',
    });
  });

  it('rejects with a network ApiError when fetch fails', async () => {
    const { client } = clientWith(() => Promise.reject(new TypeError('Failed to fetch')));

    const error: unknown = await client.get('numbers', isNumberBody).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: 'network' });
  });
});

describe('createApiClient — writes', () => {
  it.each(['post', 'put'] as const)(
    'sends the body as JSON with %s and returns the validated body',
    async (method) => {
      const { client, fetch, initOf } = clientWith(answer({ value: 7 }, { status: 201 }));

      await expect(client[method]('numbers/1', { a: 1 }, isNumberBody)).resolves.toEqual({
        value: 7,
      });
      expect(fetch.mock.calls[0]?.[0]).toBe('http://api.test/api/numbers/1');
      const init = initOf();
      expect(init.method).toBe(method.toUpperCase());
      expect(init.body).toBe('{"a":1}');
      expect(init.headers).toMatchObject({
        Accept: 'application/json',
        'Content-Type': 'application/json',
      });
    },
  );

  it('sends a GET without body nor Content-Type', async () => {
    const { client, initOf } = clientWith(answer({ value: 42 }));

    await client.get('numbers', isNumberBody);
    const init = initOf();
    expect(init.method).toBe('GET');
    expect(init).not.toHaveProperty('body');
    expect(init.headers).not.toHaveProperty('Content-Type');
  });

  it('sends a DELETE without body and resolves on an empty 204', async () => {
    const { client, fetch, initOf } = clientWith(noContent);

    await expect(client.delete('sites/s1')).resolves.toBeUndefined();
    expect(fetch.mock.calls[0]?.[0]).toBe('http://api.test/api/sites/s1');
    expect(initOf().method).toBe('DELETE');
    expect(initOf()).not.toHaveProperty('body');
  });

  it('sends a POST without body and resolves on an empty 204', async () => {
    const { client, initOf } = clientWith(noContent);

    await expect(client.postNoContent('auth/logout')).resolves.toBeUndefined();
    expect(initOf().method).toBe('POST');
    expect(initOf()).not.toHaveProperty('body');
    expect(initOf().headers).not.toHaveProperty('Content-Type');
  });

  it('sends a DELETE with a JSON body when given one', async () => {
    const { client, initOf } = clientWith(noContent);

    await expect(client.delete('me', { body: { password: 'p' } })).resolves.toBeUndefined();
    expect(initOf().method).toBe('DELETE');
    expect(initOf().body).toBe(JSON.stringify({ password: 'p' }));
    expect(initOf().headers).toMatchObject({ 'Content-Type': 'application/json' });
  });

  it('sends a PUT with a JSON body and resolves on an empty 204', async () => {
    const { client, initOf } = clientWith(noContent);

    await expect(client.putNoContent('me/password', { a: 1 })).resolves.toBeUndefined();
    expect(initOf().method).toBe('PUT');
    expect(initOf().body).toBe(JSON.stringify({ a: 1 }));
  });

  it('reads the code of a refused DELETE', async () => {
    const { client } = clientWith(
      answer({ statusCode: 409, code: 'site-in-use' }, { status: 409 }),
    );

    await expect(client.delete('sites/s1')).rejects.toMatchObject({
      kind: 'http',
      status: 409,
      code: 'site-in-use',
    });
  });

  it('reads the field errors of a 400', async () => {
    const fieldErrors = { 'participation.maxDepthM': ['max'], 'observations.3.label': ['length'] };
    const { client } = clientWith(
      answer({ statusCode: 400, code: 'validation-failed', fieldErrors }, { status: 400 }),
    );

    const error: unknown = await client.post('dives', {}, isNumberBody).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: 'http',
      status: 400,
      code: 'validation-failed',
      fieldErrors,
    });
  });

  it('reads the code of a 409', async () => {
    const { client } = clientWith(
      answer({ statusCode: 409, code: 'identifier-conflict' }, { status: 409 }),
    );

    const error: unknown = await client.put('dives/d1', {}, isNumberBody).catch((e: unknown) => e);
    expect(error).toMatchObject({ kind: 'http', status: 409, code: 'identifier-conflict' });
    expect(error).toMatchObject({ fieldErrors: undefined });
  });

  it.each([
    ['a body that is not JSON', undefined, 502],
    ['an empty body', undefined, 404],
    ['malformed field errors', { code: 42, fieldErrors: { a: 'max' } }, 400],
  ])('keeps the status alone for %s', async (_label, body, status) => {
    const { client } = clientWith(answer(body, { status }));

    const error: unknown = await client.post('dives', {}, isNumberBody).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: 'http', status, code: undefined, fieldErrors: undefined });
  });
});

describe('createApiClient — timeout and cancellation', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects with a timeout ApiError once the delay is over', async () => {
    vi.useFakeTimers();
    const { client } = clientWith(hang, { timeoutMs: 10_000 });

    const settled = client.post('dives', {}, isNumberBody).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(9_999);
    let isPending = true;
    void settled.then(() => {
      isPending = false;
    });
    await Promise.resolve();
    expect(isPending).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    const error = await settled;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: 'timeout' });
  });

  it('stops the timer once the request settles', async () => {
    vi.useFakeTimers();
    const { client } = clientWith(answer({ value: 1 }));

    await client.get('numbers', isNumberBody);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('propagates the caller abort untouched, not as an ApiError', async () => {
    const caller = createFakeAbortController();
    const { client } = clientWith(hang);

    const settled = client.get('numbers', isNumberBody, { signal: caller.signal });
    caller.abort();
    const error: unknown = await settled.catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'Aborted' });
  });

  it('aborts at once for a caller signal already aborted', async () => {
    const caller = createFakeAbortController();
    caller.abort();
    const { client, initOf } = clientWith(hang);

    await expect(client.get('numbers', isNumberBody, { signal: caller.signal })).rejects.toThrow(
      'Aborted',
    );
    expect(initOf().signal.aborted).toBe(true);
  });

  it("aborts the request with the caller's reason", async () => {
    const caller = createFakeAbortController();
    const { client, initOf } = clientWith(hang);
    const reason = new Error('Left the page');

    const settled = client.get('numbers', isNumberBody, { signal: caller.signal });
    caller.abort(reason);
    await settled.catch(() => undefined);
    expect(initOf().signal.reason).toBe(reason);
  });

  it('stops listening to the caller signal once the request settles', async () => {
    const caller = createFakeAbortController();
    const { client } = clientWith(answer({ value: 1 }));

    await client.get('numbers', isNumberBody, { signal: caller.signal });
    expect(caller.signal.listenerCount()).toBe(0);
  });
});

describe('createApiClient — session', () => {
  it.each(['get', 'delete'] as const)(
    'sends the cookie of the origin with %s, and no Authorization',
    async (method) => {
      const { client, initOf } = clientWith(method === 'get' ? answer({ value: 1 }) : noContent);

      await (method === 'get' ? client.get('numbers', isNumberBody) : client.delete('numbers/1'));
      expect(initOf().credentials).toBe('same-origin');
      expect(initOf().headers).not.toHaveProperty('Authorization');
    },
  );

  it.each(['get', 'post'] as const)(
    'sends the Bearer token with %s, and no cookie',
    async (method) => {
      const auth: ApiAuth = { kind: 'bearer', token: 'edm_token' };
      const { client, initOf } = clientWith(answer({ value: 1 }), { auth });

      await (method === 'get'
        ? client.get('numbers', isNumberBody)
        : client.post('numbers', {}, isNumberBody));
      expect(initOf().credentials).toBe('omit');
      expect(initOf().headers).toMatchObject({ Authorization: 'Bearer edm_token' });
    },
  );

  it.each([
    [401, 'unauthenticated'],
    [403, 'consent-required'],
    [403, 'onboarding-required'],
  ])('reads the code of a %i %s', async (status, code) => {
    const { client } = clientWith(answer({ statusCode: status, code }, { status }));

    const error: unknown = await client.get('dives', isNumberBody).catch((e: unknown) => e);
    expect(isApiHttpError(error, status, code)).toBe(true);
    expect(isApiHttpError(error, status, 'forbidden')).toBe(false);
  });

  it.each([
    [401, 'unauthenticated'],
    [403, 'forbidden'],
  ] as const)('reports a %i as %s before rejecting', async (status, event) => {
    const onSessionError = vi.fn<(event: SessionEvent) => void>();
    const { client, fetch } = clientWith(answer(undefined, { status }), { onSessionError });

    await expect(client.get('numbers', isNumberBody)).rejects.toMatchObject({ status });
    expect(onSessionError).toHaveBeenCalledExactlyOnceWith(event);
    // Never retried.
    expect(fetch).toHaveBeenCalledTimes(1);
    // Never retried.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('reports nothing for another status', async () => {
    const onSessionError = vi.fn<(event: SessionEvent) => void>();
    const { client } = clientWith(answer(undefined, { status: 500 }), { onSessionError });

    await expect(client.get('numbers', isNumberBody)).rejects.toMatchObject({ status: 500 });
    expect(onSessionError).not.toHaveBeenCalled();
  });

  it('reads the Retry-After of a 429', async () => {
    const { client } = clientWith(
      answer(
        { statusCode: 429, code: 'too-many-attempts' },
        { status: 429, headers: { 'Retry-After': '42' } },
      ),
    );

    await expect(client.post('auth/login', {}, isNumberBody)).rejects.toMatchObject({
      status: 429,
      code: 'too-many-attempts',
      retryAfterS: 42,
    });
  });
});

describe('parseRetryAfter', () => {
  const now = Date.parse('2026-11-24T10:00:00Z');

  it.each([
    ['a delay in seconds', '120', 120],
    ['a delay with spaces', ' 5 ', 5],
    ['an HTTP date', 'Tue, 24 Nov 2026 10:01:30 GMT', 90],
    ['a past date', 'Tue, 24 Nov 2026 09:00:00 GMT', 0],
  ])('reads %s', (_label, value, expected) => {
    expect(parseRetryAfter(value, now)).toBe(expected);
  });

  it.each([
    ['a long delay', '86400', 3600],
    ['a far date', 'Wed, 24 Nov 2027 10:00:00 GMT', 3600],
  ])('caps %s at an hour', (_label, value, expected) => {
    expect(parseRetryAfter(value, now)).toBe(expected);
  });

  it.each([
    ['no header', null],
    ['an empty value', ''],
    ['garbage', 'soon'],
    ['a negative delay', '-3'],
    ['a decimal delay', '1.5'],
    ['an RFC 850 date', 'Tuesday, 24-Nov-26 10:01:30 GMT'],
    ['an asctime date', 'Tue Nov 24 10:01:30 2026'],
    ['an ISO date', '2026-11-24T10:01:30Z'],
    ['a date with a time zone', 'Tue, 24 Nov 2026 10:01:30 +0100'],
  ])('gives nothing for %s', (_label, value) => {
    expect(parseRetryAfter(value, now)).toBeUndefined();
  });
});
