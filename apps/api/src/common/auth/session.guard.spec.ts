import 'reflect-metadata';
import { Controller, Get, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { AppConfigService } from '../../config/app-config.service';
import type { OnboardingService } from '../../modules/accounts/onboarding.service';
import type { ResolvedSession, SessionService } from '../../modules/auth/session.service';
import {
  ConsentRequiredError,
  ForbiddenError,
  OnboardingRequiredError,
  UnauthenticatedError,
} from '../errors/domain-errors';
import { AllowIncompleteProfile } from './allow-incomplete-profile.decorator';
import { Audiences } from './audiences.decorator';
import { authContextOf } from './auth-context';
import { Public } from './public.decorator';
import { Roles } from './roles.decorator';
import { SessionCookies } from './session-cookie';
import { SessionGuard } from './session.guard';

const TOKEN = 'Tk1aW1pKUq1Gk0pXs0cH3xqzU8wQe6R2yQm4vN9bL7s';
const OTHER_TOKEN = 'Zz9yX8wV7uT6sR5qP4oN3mL2kJ1iH0gF9eD8cB7aA6b';
const WEB_COOKIE = `edeep_sid=${TOKEN}`;
const BEARER = `Bearer edm_${TOKEN}`;
const ADMIN_COOKIE = `edeep_admin_sid=${TOKEN}`;
const NOW = new Date('2026-11-24T10:00:00.000Z');

const DIVER_SESSION: ResolvedSession = {
  sessionId: 'session-1',
  accountId: 'account-1',
  diverId: 'diver-1',
  role: 'diver',
  audience: 'web',
  lastSeenAt: NOW,
  expiresAt: new Date(NOW.getTime() + 86_400_000),
};
const SUPPORT_SESSION: ResolvedSession = {
  ...DIVER_SESSION,
  accountId: 'account-2',
  diverId: null,
  role: 'support',
  audience: 'admin',
};
const ADMIN_SESSION: ResolvedSession = { ...SUPPORT_SESSION, role: 'admin' };
const MOBILE_SESSION: ResolvedSession = { ...DIVER_SESSION, audience: 'mobile' };

// Routes of every kind, declared as the real controllers are.
@Controller('dives')
class LogbookController {
  @Get(':id')
  findOne(): void {}
}

@Controller('me')
@AllowIncompleteProfile()
class AccountController {
  @Get()
  describe(): void {}
}

@Controller('admin/me')
class AdminController {
  @Get()
  describe(): void {}

  @Get('accounts')
  @Roles('admin')
  adminsOnly(): void {}
}

@Controller('dashboard')
@Audiences('web')
class WebOnlyController {
  @Get()
  summary(): void {}
}

@Controller('sync')
@Audiences('mobile')
class MobileOnlyController {
  @Get()
  pull(): void {}
}

@Controller('health')
@Public()
class PublicController {
  @Get()
  check(): void {}
}

@Controller(['dives', 'admin/dives'])
class AmbiguousController {
  @Get()
  list(): void {}
}

/** A controller class and the name of one of its handlers. */
type Route = readonly [controller: { readonly prototype: object }, method: string];
const LOGBOOK: Route = [LogbookController, 'findOne'];
const ACCOUNT: Route = [AccountController, 'describe'];
const ADMIN: Route = [AdminController, 'describe'];
const ADMIN_ONLY: Route = [AdminController, 'adminsOnly'];
const PUBLIC: Route = [PublicController, 'check'];
const WEB_ONLY: Route = [WebOnlyController, 'summary'];
const MOBILE_ONLY: Route = [MobileOnlyController, 'pull'];
const AMBIGUOUS: Route = [AmbiguousController, 'list'];

const resolve = jest.fn<Promise<ResolvedSession | null>, [string, string]>();
const touch = jest.fn<Promise<boolean>, [ResolvedSession]>();
const statusOf = jest.fn<Promise<string>, [string]>();

function guard(): SessionGuard {
  const values: Record<string, unknown> = { SESSION_COOKIE_SECURE: false };
  const config = { get: (key: string) => values[key] } as unknown as AppConfigService;
  return new SessionGuard(
    new Reflector(),
    new SessionCookies(config, { now: () => NOW }),
    { resolve, touch } as unknown as SessionService,
    { statusOf } as unknown as OnboardingService,
  );
}

interface Call {
  readonly context: ExecutionContext;
  readonly request: Request;
  readonly setHeader: jest.Mock<void, [string, string]>;
}

interface Credentials {
  readonly cookie?: string | undefined;
  /** Every `Authorization` value, as `IncomingMessage.headersDistinct` holds them. */
  readonly authorization?: readonly string[];
}

function call([controller, method]: Route, cookie?: string, type = 'http'): Call {
  return callWith([controller, method], { cookie }, type);
}

function callWith(
  [controller, method]: Route,
  { cookie, authorization }: Credentials,
  type = 'http',
): Call {
  const handler: unknown = Reflect.get(controller.prototype, method);
  const request = {
    headers: { cookie, authorization: authorization?.[0] },
    headersDistinct: { authorization },
  } as unknown as Request;
  const setHeader = jest.fn<void, [string, string]>();
  const response = { setHeader } as unknown as Response;
  const context = {
    getType: () => type,
    getClass: () => controller,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
  } as unknown as ExecutionContext;
  return { context, request, setHeader };
}

describe('SessionGuard', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    resolve.mockResolvedValue(null);
    touch.mockResolvedValue(false);
    statusOf.mockResolvedValue('complete');
  });

  it('refuses any context but HTTP', async () => {
    await expect(guard().canActivate(call(LOGBOOK, WEB_COOKIE, 'rpc').context)).resolves.toBe(
      false,
    );
    expect(resolve).not.toHaveBeenCalled();
  });

  it('lets a @Public route through without reading any session nor marking it no-store', async () => {
    const { context, request, setHeader } = call(PUBLIC);

    await expect(guard().canActivate(context)).resolves.toBe(true);
    expect(resolve).not.toHaveBeenCalled();
    expect(setHeader).not.toHaveBeenCalled();
    expect(authContextOf(request)).toBeUndefined();
  });

  describe('web routes', () => {
    it('401 without a cookie, marked no-store first, without any lookup', async () => {
      const { context, setHeader } = call(LOGBOOK);

      await expect(guard().canActivate(context)).rejects.toThrow(UnauthenticatedError);
      expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(resolve).not.toHaveBeenCalled();
    });

    it('401 for an unknown or expired session', async () => {
      await expect(guard().canActivate(call(LOGBOOK, WEB_COOKIE).context)).rejects.toThrow(
        UnauthenticatedError,
      );
      expect(resolve).toHaveBeenCalledWith(TOKEN, 'web');
      expect(touch).not.toHaveBeenCalled();
    });

    it('401 for two different web cookies (ambiguous), without any lookup', async () => {
      const cookie = `${WEB_COOKIE}; edeep_sid=${OTHER_TOKEN}`;

      await expect(guard().canActivate(call(LOGBOOK, cookie).context)).rejects.toThrow(
        UnauthenticatedError,
      );
      expect(resolve).not.toHaveBeenCalled();
    });

    it('401 with the admin cookie only: the audience comes from the path', async () => {
      resolve.mockResolvedValue(SUPPORT_SESSION);

      await expect(guard().canActivate(call(LOGBOOK, ADMIN_COOKIE).context)).rejects.toThrow(
        UnauthenticatedError,
      );
      expect(resolve).not.toHaveBeenCalled();
    });

    it('lets a complete diver through: touched, context attached with the branded diver', async () => {
      resolve.mockResolvedValue(DIVER_SESSION);
      const { context, request, setHeader } = call(LOGBOOK, WEB_COOKIE);

      await expect(guard().canActivate(context)).resolves.toBe(true);
      expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(touch).toHaveBeenCalledWith(DIVER_SESSION);
      expect(statusOf).toHaveBeenCalledWith('diver-1');
      expect(authContextOf(request)).toEqual({
        accountId: 'account-1',
        diverId: 'diver-1',
        role: 'diver',
        audience: 'web',
        sessionId: 'session-1',
      });
    });

    it.each([
      ['profile-required', OnboardingRequiredError],
      ['consent-required', ConsentRequiredError],
    ])('403 on the dive log for a %s profile, still touched', async (status, error) => {
      resolve.mockResolvedValue(DIVER_SESSION);
      statusOf.mockResolvedValue(status);
      const { context, request } = call(LOGBOOK, WEB_COOKIE);

      await expect(guard().canActivate(context)).rejects.toThrow(error);
      expect(touch).toHaveBeenCalledWith(DIVER_SESSION);
      expect(authContextOf(request)).toBeUndefined();
    });

    it('lets an incomplete profile reach an @AllowIncompleteProfile route, unchecked', async () => {
      resolve.mockResolvedValue(DIVER_SESSION);
      statusOf.mockResolvedValue('profile-required');

      await expect(guard().canActivate(call(ACCOUNT, WEB_COOKIE).context)).resolves.toBe(true);
      expect(statusOf).not.toHaveBeenCalled();
    });

    it('403 forbidden for a staff session resolved on the web audience (defence in depth)', async () => {
      resolve.mockResolvedValue({ ...SUPPORT_SESSION, audience: 'web' });

      await expect(guard().canActivate(call(ACCOUNT, WEB_COOKIE).context)).rejects.toThrow(
        ForbiddenError,
      );
      expect(touch).not.toHaveBeenCalled();
    });
  });

  describe('admin routes', () => {
    it('401 with the web cookie only', async () => {
      resolve.mockResolvedValue(DIVER_SESSION);

      await expect(guard().canActivate(call(ADMIN, WEB_COOKIE).context)).rejects.toThrow(
        UnauthenticatedError,
      );
      expect(resolve).not.toHaveBeenCalled();
    });

    it('lets a staff session through on the admin audience, without onboarding check', async () => {
      resolve.mockResolvedValue(SUPPORT_SESSION);
      const { context, request } = call(ADMIN, ADMIN_COOKIE);

      await expect(guard().canActivate(context)).resolves.toBe(true);
      expect(resolve).toHaveBeenCalledWith(TOKEN, 'admin');
      expect(touch).toHaveBeenCalledWith(SUPPORT_SESSION);
      expect(statusOf).not.toHaveBeenCalled();
      expect(authContextOf(request)).toMatchObject({ role: 'support', diverId: null });
    });

    it('403 forbidden for a diver session resolved on the admin audience (defence in depth)', async () => {
      resolve.mockResolvedValue({ ...DIVER_SESSION, audience: 'admin' });

      await expect(guard().canActivate(call(ADMIN, ADMIN_COOKIE).context)).rejects.toThrow(
        ForbiddenError,
      );
      expect(touch).not.toHaveBeenCalled();
    });

    it('@Roles narrows the staff roles: 403 for support, through for admin', async () => {
      resolve.mockResolvedValue(SUPPORT_SESSION);
      await expect(guard().canActivate(call(ADMIN_ONLY, ADMIN_COOKIE).context)).rejects.toThrow(
        ForbiddenError,
      );

      resolve.mockResolvedValue(ADMIN_SESSION);
      await expect(guard().canActivate(call(ADMIN_ONLY, ADMIN_COOKIE).context)).resolves.toBe(true);
    });
  });

  describe('mobile Bearer (D52)', () => {
    it('lets a complete diver through on a shared route: mobile audience, prefix stripped', async () => {
      resolve.mockResolvedValue(MOBILE_SESSION);
      const { context, request, setHeader } = callWith(LOGBOOK, { authorization: [BEARER] });

      await expect(guard().canActivate(context)).resolves.toBe(true);
      expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
      expect(resolve).toHaveBeenCalledWith(TOKEN, 'mobile');
      expect(touch).toHaveBeenCalledWith(MOBILE_SESSION);
      expect(statusOf).toHaveBeenCalledWith('diver-1');
      expect(authContextOf(request)).toMatchObject({ audience: 'mobile', role: 'diver' });
    });

    it('ignores the other cookies in Bearer mode', async () => {
      resolve.mockResolvedValue(MOBILE_SESSION);
      const { context } = callWith(LOGBOOK, { authorization: [BEARER], cookie: 'theme=dark' });

      await expect(guard().canActivate(context)).resolves.toBe(true);
    });

    it('lets it through on a mobile-only route, where the web cookie is refused', async () => {
      resolve.mockResolvedValue(MOBILE_SESSION);
      await expect(
        guard().canActivate(callWith(MOBILE_ONLY, { authorization: [BEARER] }).context),
      ).resolves.toBe(true);

      resolve.mockResolvedValue(DIVER_SESSION);
      await expect(guard().canActivate(call(MOBILE_ONLY, WEB_COOKIE).context)).rejects.toThrow(
        UnauthenticatedError,
      );
      expect(resolve).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a web-only route', WEB_ONLY],
      ['an admin route', ADMIN],
    ])('401 on %s, without any lookup', async (_case, route) => {
      resolve.mockResolvedValue(MOBILE_SESSION);

      await expect(
        guard().canActivate(callWith(route, { authorization: [BEARER] }).context),
      ).rejects.toThrow(UnauthenticatedError);
      expect(resolve).not.toHaveBeenCalled();
    });

    it('lets the web cookie through on a web-only route', async () => {
      resolve.mockResolvedValue(DIVER_SESSION);

      await expect(guard().canActivate(call(WEB_ONLY, WEB_COOKIE).context)).resolves.toBe(true);
      expect(resolve).toHaveBeenCalledWith(TOKEN, 'web');
    });

    it.each([
      ['a web cookie', LOGBOOK, WEB_COOKIE],
      ['an admin cookie', LOGBOOK, ADMIN_COOKIE],
      ['an admin cookie, on an admin route', ADMIN, ADMIN_COOKIE],
      ['an empty web cookie', LOGBOOK, 'edeep_sid='],
    ])('401 for a Bearer next to %s, without any lookup', async (_case, route, cookie) => {
      resolve.mockResolvedValue(MOBILE_SESSION);

      await expect(
        guard().canActivate(callWith(route, { authorization: [BEARER], cookie }).context),
      ).rejects.toThrow(UnauthenticatedError);
      expect(resolve).not.toHaveBeenCalled();
    });

    it.each<[string, readonly string[]]>([
      ['empty', ['']],
      ['lowercase scheme', [`bearer edm_${TOKEN}`]],
      ['without the prefix', [`Bearer ${TOKEN}`]],
      ['several values', [BEARER, BEARER]],
    ])('401 for a malformed Authorization (%s), without any lookup', async (_case, values) => {
      resolve.mockResolvedValue(MOBILE_SESSION);

      await expect(
        guard().canActivate(callWith(LOGBOOK, { authorization: values }).context),
      ).rejects.toThrow(UnauthenticatedError);
      expect(resolve).not.toHaveBeenCalled();
    });

    it('401 for a staff session presented as a Bearer (resolve refuses the audience)', async () => {
      resolve.mockResolvedValue(null);

      await expect(
        guard().canActivate(callWith(LOGBOOK, { authorization: [BEARER] }).context),
      ).rejects.toThrow(UnauthenticatedError);
      expect(resolve).toHaveBeenCalledWith(TOKEN, 'mobile');
      expect(touch).not.toHaveBeenCalled();
    });

    it.each([
      ['profile-required', OnboardingRequiredError],
      ['consent-required', ConsentRequiredError],
    ])('403 on the dive log for a %s mobile profile', async (status, error) => {
      resolve.mockResolvedValue(MOBILE_SESSION);
      statusOf.mockResolvedValue(status);
      const { context, request } = callWith(LOGBOOK, { authorization: [BEARER] });

      await expect(guard().canActivate(context)).rejects.toThrow(error);
      expect(authContextOf(request)).toBeUndefined();
    });

    it('lets an incomplete mobile profile reach an @AllowIncompleteProfile route', async () => {
      resolve.mockResolvedValue(MOBILE_SESSION);
      statusOf.mockResolvedValue('consent-required');

      await expect(
        guard().canActivate(callWith(ACCOUNT, { authorization: [BEARER] }).context),
      ).resolves.toBe(true);
      expect(statusOf).not.toHaveBeenCalled();
    });

    it('a @Public route reads no credential, even a mixed one', async () => {
      const { context } = callWith(PUBLIC, { authorization: ['junk'], cookie: WEB_COOKIE });

      await expect(guard().canActivate(context)).resolves.toBe(true);
      expect(resolve).not.toHaveBeenCalled();
    });
  });

  it('refuses to guess the audience of a route with several paths (500)', async () => {
    await expect(guard().canActivate(call(AMBIGUOUS, WEB_COOKIE).context)).rejects.toThrow(
      'Unsupported route path metadata',
    );
    expect(resolve).not.toHaveBeenCalled();
  });
});
