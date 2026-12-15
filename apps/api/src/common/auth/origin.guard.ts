import { Inject, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AppConfigService } from '../../config/app-config.service';
import { ForbiddenError } from '../errors/domain-errors';
import { NATIVE_CLIENT_KEY } from './native-client.decorator';
import { SessionCookies } from './session-cookie';
import { readSessionCredential } from './session-credential';

/** Methods that change nothing (RFC 9110 §9.2.1): never a cross-site request forgery. */
export const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard (`APP_GUARD`), before the `SessionGuard`: refuses a state-changing request that a
 * browser did not send from one of our own pages (CSRF, D34, D52). On every unsafe method, public
 * routes included (sign-in, sign-up, sign-out):
 * - a present `Sec-Fetch-Site` (set by the browser, unforgeable by a page) must be `same-origin`,
 *   whatever else the request carries, a Bearer included;
 * - without it (older browsers, native apps), an `Origin` listed in `ALLOWED_ORIGINS` passes, and
 *   any other present `Origin` is refused;
 * - without both, only a native client passes: a request carrying a well-formed mobile Bearer
 *   (`Bearer edm_…`, the exact form the `SessionGuard` accepts) and no session cookie, or a
 *   `@NativeClient()` route (the mobile login). A Bearer is no ambient credential: a third-party
 *   page cannot add it without a CORS preflight, which nothing accepts. Any other `Authorization`
 *   is not enough: HTTP Basic, for one, is replayed by the browser on a cross-site request, so it
 *   proves nothing about who sent it (`403`, before the `SessionGuard` would answer `401`).
 * Otherwise: `403 forbidden`. Safe methods are not checked.
 *
 * With the cookies in `SameSite=Strict` and JSON bodies, this replaces a CSRF token. The CORS is
 * gone: same origin only (D34). Logs nothing.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowedOrigins: ReadonlySet<string>;

  constructor(
    @Inject(ConfigService) config: AppConfigService,
    private readonly reflector: Reflector,
    private readonly cookies: SessionCookies,
  ) {
    this.allowedOrigins = new Set(config.get('ALLOWED_ORIGINS', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return false;
    }
    const request = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(request.method) || this.isAllowed(request, context)) {
      return true;
    }
    throw new ForbiddenError();
  }

  private isAllowed(request: Request, context: ExecutionContext): boolean {
    const fetchSite = request.headers['sec-fetch-site'];
    // A browser that sends it tells the truth: only `same-origin` passes, whatever the `Origin`.
    if (fetchSite !== undefined) {
      return fetchSite === 'same-origin';
    }
    const { origin } = request.headers;
    if (origin !== undefined) {
      return this.allowedOrigins.has(origin);
    }
    return this.isNativeClient(request) || this.isNativeClientRoute(context);
  }

  /**
   * A well-formed mobile Bearer without any session cookie: the mobile app (D52). Read by the same
   * pure reader as the `SessionGuard` (a session cookie next to it makes it `invalid`); the cookie
   * audience passed does not matter in Bearer mode.
   */
  private isNativeClient(request: Request): boolean {
    const credential = readSessionCredential(
      { authorization: request.headersDistinct.authorization, cookie: request.headers.cookie },
      this.cookies.names(),
      'web',
    );
    return credential.kind === 'bearer';
  }

  private isNativeClientRoute(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(NATIVE_CLIENT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }
}
