import type { ApiClient, TypeGuard } from '../http/apiClient';

/** `body` as the client would give it: checked by `guard`, rejected when it does not match. */
export function answerWith<T>(body: unknown, guard: TypeGuard<T>): Promise<T> {
  return guard(body)
    ? Promise.resolve(body)
    : Promise.reject(new Error('Unexpected response shape in a test.'));
}

/**
 * A fake API client for the tests: the methods given, the others rejecting (a test that only
 * reads never writes by accident).
 */
export function createFakeApiClient(methods: Partial<ApiClient> = {}): ApiClient {
  const unexpected = (method: string) => (path: string) =>
    Promise.reject(new Error(`Unexpected ${method} ${path}`));
  return {
    get: unexpected('GET'),
    post: unexpected('POST'),
    put: unexpected('PUT'),
    postNoContent: unexpected('POST'),
    putNoContent: unexpected('PUT'),
    delete: unexpected('DELETE'),
    ...methods,
  };
}
