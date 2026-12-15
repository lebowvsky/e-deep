import 'reflect-metadata';
import { Controller, Post, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AppConfigService } from '../../config/app-config.service';
import { ForbiddenError } from '../errors/domain-errors';
import { NativeClient } from './native-client.decorator';
import { OriginGuard } from './origin.guard';
import { SessionCookies } from './session-cookie';

const ALLOWED_ORIGIN = 'http://localhost:5173';
const TOKEN = 'Tk1aW1pKUq1Gk0pXs0cH3xqzU8wQe6R2yQm4vN9bL7s';
const BEARER = `Bearer edm_${TOKEN}`;

@Controller('auth')
class WebAuthController {
  @Post('login')
  login(): void {}
}

@Controller('mobile/auth')
class MobileAuthController {
  @Post('login')
  @NativeClient()
  login(): void {}
}

@Controller('mobile')
@NativeClient()
class NativeController {
  @Post('anything')
  anything(): void {}
}

function guard(): OriginGuard {
  const values: Record<string, unknown> = {
    ALLOWED_ORIGINS: [ALLOWED_ORIGIN],
    SESSION_COOKIE_SECURE: false,
  };
  const config = { get: (key: string) => values[key] } as unknown as AppConfigService;
  return new OriginGuard(
    config,
    new Reflector(),
    new SessionCookies(config, { now: () => new Date() }),
  );
}

interface Headers {
  readonly 'sec-fetch-site'?: string;
  readonly origin?: string;
  readonly cookie?: string;
}

function contextOf(
  controller: { readonly prototype: object },
  method: string,
  httpMethod: string,
  headers: Headers,
  authorization?: readonly string[],
): ExecutionContext {
  const handler: unknown = Reflect.get(controller.prototype, method);
  const request = {
    method: httpMethod,
    headers,
    headersDistinct: { authorization },
  } as unknown as Request;
  return {
    getType: () => 'http',
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

type FetchSite = 'same-origin' | 'cross-site' | 'same-site' | 'none' | undefined;
type Origin = 'allowed' | 'unlisted' | undefined;
/** `malformed`: an `Authorization` that is no mobile Bearer (HTTP Basic, ambient in a browser). */
type Credential = 'bearer' | 'malformed' | 'cookie' | 'both' | 'none';

const FETCH_SITES: readonly FetchSite[] = [
  'same-origin',
  'cross-site',
  'same-site',
  'none',
  undefined,
];
const ORIGINS: readonly Origin[] = ['allowed', 'unlisted', undefined];
const CREDENTIALS: readonly Credential[] = ['bearer', 'malformed', 'cookie', 'both', 'none'];
const NATIVE: readonly boolean[] = [true, false];

/**
 * The rule of D34 and D52, as a decision table: a present `Sec-Fetch-Site` decides alone; else a
 * present `Origin` must be listed; else only a well-formed Bearer without session cookie, or a
 * `@NativeClient()` route, passes (a malformed `Authorization` does not).
 */
function expected(fetchSite: FetchSite, origin: Origin, credential: Credential, native: boolean) {
  if (fetchSite !== undefined) {
    return fetchSite === 'same-origin';
  }
  if (origin !== undefined) {
    return origin === 'allowed';
  }
  return credential === 'bearer' || native;
}

const MATRIX = FETCH_SITES.flatMap((fetchSite) =>
  ORIGINS.flatMap((origin) =>
    CREDENTIALS.flatMap((credential) =>
      NATIVE.map(
        (native) =>
          [
            fetchSite ?? 'absent',
            origin ?? 'absent',
            credential,
            native,
            expected(fetchSite, origin, credential, native),
          ] as const,
      ),
    ),
  ),
);

function headersOf(
  fetchSite: string,
  origin: string,
  credential: Credential,
): [Headers, readonly string[] | undefined] {
  const cookie =
    credential === 'cookie' || credential === 'both' ? `edeep_sid=${TOKEN}` : undefined;
  const authorization =
    credential === 'bearer' || credential === 'both'
      ? [BEARER]
      : credential === 'malformed'
        ? ['Basic dXNlcjpwYXNz']
        : undefined;
  return [
    {
      ...(fetchSite === 'absent' ? {} : { 'sec-fetch-site': fetchSite }),
      ...(origin === 'absent'
        ? {}
        : { origin: origin === 'allowed' ? ALLOWED_ORIGIN : 'https://evil.example' }),
      ...(cookie === undefined ? {} : { cookie }),
    },
    authorization,
  ];
}

describe('OriginGuard', () => {
  it('refuses any context but HTTP', () => {
    const context = { getType: () => 'rpc' } as unknown as ExecutionContext;

    expect(guard().canActivate(context)).toBe(false);
  });

  describe('header matrix on POST: Sec-Fetch-Site × Origin × credential × @NativeClient', () => {
    it.each(MATRIX)(
      'Sec-Fetch-Site %s, Origin %s, credential %s, @NativeClient %s → passes: %s',
      (fetchSite, origin, credential, native, passes) => {
        const [headers, authorization] = headersOf(fetchSite, origin, credential);
        const [controller, method] = native
          ? [MobileAuthController, 'login']
          : [WebAuthController, 'login'];
        const context = contextOf(controller, method, 'POST', headers, authorization);

        if (passes) {
          expect(guard().canActivate(context)).toBe(true);
        } else {
          expect(() => guard().canActivate(context)).toThrow(ForbiddenError);
        }
      },
    );
  });

  it.each(['GET', 'HEAD', 'OPTIONS'])('never checks %s, even from another site', (method) => {
    const context = contextOf(WebAuthController, 'login', method, {
      'sec-fetch-site': 'cross-site',
      origin: 'https://evil.example',
    });

    expect(guard().canActivate(context)).toBe(true);
  });

  it.each(['PUT', 'PATCH', 'DELETE'])('checks %s like POST', (method) => {
    expect(() => guard().canActivate(contextOf(WebAuthController, 'login', method, {}))).toThrow(
      ForbiddenError,
    );
    expect(guard().canActivate(contextOf(WebAuthController, 'login', method, {}, [BEARER]))).toBe(
      true,
    );
  });

  // HTTP Basic is ambient (replayed by a browser cross-site): only a well-formed Bearer, the
  // credential no page can attach, exempts a request from the origin check.
  it.each<[string, readonly string[]]>([
    ['HTTP Basic', ['Basic x']],
    ['an empty value', ['']],
    ['a Bearer without the edm_ prefix', [`Bearer ${TOKEN}`]],
    ['a lowercase scheme', [`bearer edm_${TOKEN}`]],
    ['two Bearers', [BEARER, BEARER]],
  ])('refuses %s without Origin (403 before the SessionGuard)', (_case, authorization) => {
    const context = contextOf(WebAuthController, 'login', 'POST', {}, authorization);

    expect(() => guard().canActivate(context)).toThrow(ForbiddenError);
  });

  it('lets a malformed Authorization through on a @NativeClient() route', () => {
    const context = contextOf(MobileAuthController, 'login', 'POST', {}, ['Basic x']);

    expect(guard().canActivate(context)).toBe(true);
  });

  it('refuses a Bearer next to an admin session cookie without Origin', () => {
    const context = contextOf(
      WebAuthController,
      'login',
      'POST',
      { cookie: `edeep_admin_sid=${TOKEN}` },
      [BEARER],
    );

    expect(() => guard().canActivate(context)).toThrow(ForbiddenError);
  });

  it('lets a Bearer through next to cookies that are not session cookies', () => {
    const context = contextOf(WebAuthController, 'login', 'POST', { cookie: 'theme=dark' }, [
      BEARER,
    ]);

    expect(guard().canActivate(context)).toBe(true);
  });

  it('reads @NativeClient() on the controller too', () => {
    expect(guard().canActivate(contextOf(NativeController, 'anything', 'POST', {}))).toBe(true);
  });
});
