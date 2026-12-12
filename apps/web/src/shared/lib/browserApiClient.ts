import { createApiClient, type ApiClient, type ApiClientConfig } from '@e-deep/client/http';

export type BrowserApiClientOptions = Pick<
  ApiClientConfig<AbortSignal>,
  'baseUrl' | 'timeoutMs' | 'onSessionError'
>;

/**
 * The API client of the browser (D48): its `fetch` and `AbortController`, and the session cookie
 * of the front's own origin (D33, D34). `fetch` is read at call time, so a test that stubs it is
 * heard.
 */
export function createBrowserApiClient(options: BrowserApiClientOptions): ApiClient {
  return createApiClient({
    ...options,
    auth: { kind: 'same-origin-cookie' },
    // An arrow: a browser refuses a `fetch` called as a method of another object.
    fetch: (url, init) => fetch(url, init),
    createAbortController: () => new AbortController(),
  });
}
