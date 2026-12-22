import { ApiError } from '@e-deep/client/http';

import type { AppVariant } from '@/shared/config/variant';
import {
  API_BASE_URL,
  restoreApiBaseUrl,
  setApiBaseUrl,
  authorizationOf,
  fakeFetch,
  jsonResponse,
  TOKEN,
} from '@/features/auth/testing/sessionFixtures';

import { ApiConfigurationError, createAppApiClient, resolveApiBaseUrl } from './apiClient';

let mockVariant: AppVariant = 'production';

jest.mock('@/shared/config/variant', () => ({
  appVariant: () => mockVariant,
}));

const isAnything = (value: unknown): value is unknown => value !== undefined;

let fetchSpy: jest.SpiedFunction<typeof fetch>;

beforeEach(() => {
  mockVariant = 'production';
  setApiBaseUrl(API_BASE_URL);
  fetchSpy = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(fakeFetch({ 'GET me': () => Promise.resolve(jsonResponse(200, {})) }));
});

afterEach(() => {
  fetchSpy.mockRestore();
  restoreApiBaseUrl();
});

describe('resolveApiBaseUrl', () => {
  it.each(['preview', 'production'] as const)('requires https in %s', (variant) => {
    expect(resolveApiBaseUrl('https://edeep-diving.com/api', variant)).toBe(
      'https://edeep-diving.com/api',
    );
    expect(() => resolveApiBaseUrl('http://192.168.1.10:3000/api', variant)).toThrow(
      new ApiConfigurationError('insecure'),
    );
  });

  it('allows http in development', () => {
    expect(resolveApiBaseUrl('http://192.168.1.10:3000/api', 'development')).toBe(
      'http://192.168.1.10:3000/api',
    );
  });

  it.each([undefined, '', '   '])('refuses a missing base (%p)', (value) => {
    expect(() => resolveApiBaseUrl(value, 'development')).toThrow(
      new ApiConfigurationError('missing'),
    );
  });

  it('refuses a base that is not an http(s) URL, without quoting it', () => {
    let thrown: unknown;
    try {
      resolveApiBaseUrl('ftp://secret.example.test', 'development');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toEqual(new ApiConfigurationError('invalid'));
    expect(thrown instanceof Error && thrown.message).not.toContain('secret');
  });
});

describe('createAppApiClient', () => {
  it('sends the token as a Bearer, without cookies', async () => {
    await createAppApiClient({ token: TOKEN }).get('me', isAnything);

    const [url, init] = fetchSpy.mock.calls[0] ?? [];
    expect(url).toBe(`${API_BASE_URL}/me`);
    expect(authorizationOf(init)).toBe(`Bearer ${TOKEN}`);
    expect(init?.credentials).toBe('omit');
  });

  it('sends no Authorization nor cookie without a token', async () => {
    await createAppApiClient().get('me', isAnything);

    const init = fetchSpy.mock.calls[0]?.[1];
    expect(authorizationOf(init)).toBeUndefined();
    expect(init?.credentials).toBe('omit');
  });

  it('calls onUnauthenticated on a 401, never with the token in the error', async () => {
    fetchSpy.mockImplementation(
      fakeFetch({
        'GET me': () => Promise.resolve(jsonResponse(401, { code: 'unauthenticated' })),
      }),
    );
    const onUnauthenticated = jest.fn();

    const failure = createAppApiClient({ token: TOKEN, onUnauthenticated }).get('me', isAnything);

    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.not.toHaveProperty('message', expect.stringContaining(TOKEN));
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('does not call onUnauthenticated on a 403', async () => {
    fetchSpy.mockImplementation(
      fakeFetch({ 'GET me': () => Promise.resolve(jsonResponse(403, { code: 'forbidden' })) }),
    );
    const onUnauthenticated = jest.fn();

    await expect(
      createAppApiClient({ token: TOKEN, onUnauthenticated }).get('me', isAnything),
    ).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthenticated).not.toHaveBeenCalled();
  });

  it('sends nothing when the base is http outside development', () => {
    setApiBaseUrl('http://192.168.1.10:3000/api');

    expect(() => createAppApiClient({ token: TOKEN })).toThrow(
      new ApiConfigurationError('insecure'),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('sends nothing when the base is missing', () => {
    setApiBaseUrl(undefined);

    expect(() => createAppApiClient()).toThrow(new ApiConfigurationError('missing'));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('accepts http in development', async () => {
    mockVariant = 'development';
    setApiBaseUrl('http://192.168.1.10:3000/api');
    fetchSpy.mockResolvedValue(jsonResponse(200, {}));

    await createAppApiClient().get('me', isAnything);

    expect(fetchSpy.mock.calls[0]?.[0]).toBe('http://192.168.1.10:3000/api/me');
  });

  it('refuses an http(s) base that is not an absolute URL', () => {
    setApiBaseUrl('https://');

    expect(() => createAppApiClient()).toThrow(new ApiConfigurationError('invalid'));
  });
});
