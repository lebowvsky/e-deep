import type { AccountRole } from '@e-deep/shared';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { OnboardingService } from '../../modules/accounts/onboarding.service';
import { AUDIENCE_ROLES } from '../../modules/auth/audience-roles';
import type { DiverAudience, SessionAudience } from '../../modules/auth/session-audiences';
import { SessionService, type ResolvedSession } from '../../modules/auth/session.service';
import {
  ConsentRequiredError,
  ForbiddenError,
  OnboardingRequiredError,
  UnauthenticatedError,
} from '../errors/domain-errors';
import { ALLOW_INCOMPLETE_PROFILE_KEY } from './allow-incomplete-profile.decorator';
import { attachAuthContext, authContextOfSession, type AuthContext } from './auth-context';
import { AUDIENCES_KEY } from './audiences.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import { allowedAudiencesOf, isAdminPath, routePath } from './route-audience';
import { ROLES_KEY } from './roles.decorator';
import { SessionCookies } from './session-cookie';
import { readSessionCredential } from './session-credential';

interface Authenticated {
  readonly auth: AuthContext;
  readonly session: ResolvedSession;
}

/**
 * Global guard (`APP_GUARD`): every route needs a session unless it is `@Public()` (D37, refusal
 * by default). In order:
 * 1. `Cache-Control: no-store` on the response, so it is also on every error that follows (this
 *    guard's, the pipes', the handler's);
 * 2. the audience from the credential (D52): on `/api/admin/*` the admin cookie only; on any other
 *    path the web cookie gives `web`, an `Authorization: Bearer edm_…` gives `mobile`. It must be
 *    one the route accepts (`allowedAudiencesOf`: `@Audiences` narrows a shared route), then the
 *    session of that token must be live for that audience (`SessionService.resolve`). Otherwise
 *    `401 unauthenticated`: no credential, a malformed or ambiguous one, a session cookie next to
 *    an `Authorization` header, an audience the route does not serve, an unknown session;
 * 3. the role (`@Roles`, or the audience's roles by default): `403 forbidden` otherwise;
 * 4. the activity (`touch`), once the role is accepted;
 * 5. for a diver audience (web, mobile) on a route without `@AllowIncompleteProfile()` (the dive
 *    log): the onboarding status,
 *    `403 onboarding-required` or `403 consent-required` until it is `complete` (D38);
 * 6. the `AuthContext` handed to the handler (`@CurrentAuth()`, `@CurrentDiverId()`).
 *
 * Logs nothing: a refusal is an answer, not an event, and the request carries personal data.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly cookies: SessionCookies,
    private readonly sessions: SessionService,
    private readonly onboarding: OnboardingService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return false;
    }
    if (this.flag(context, IS_PUBLIC_KEY)) {
      return true;
    }
    const http = context.switchToHttp();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    const request = http.getRequest<Request>();
    const path = routePath(this.reflector, context.getClass(), context.getHandler());
    const allowed = allowedAudiencesOf({
      path,
      declared: this.reflector.getAllAndOverride<readonly DiverAudience[] | undefined>(
        AUDIENCES_KEY,
        [context.getHandler(), context.getClass()],
      ),
    });

    const { auth, session } = await this.authenticate(request, isAdminPath(path), allowed);
    const { audience } = auth;
    if (!this.allowedRoles(context, audience).includes(auth.role)) {
      throw new ForbiddenError();
    }
    await this.sessions.touch(session);
    if (audience !== 'admin' && !this.flag(context, ALLOW_INCOMPLETE_PROFILE_KEY)) {
      await this.assertOnboarded(auth);
    }
    attachAuthContext(request, auth);
    return true;
  }

  /**
   * The context of the credential's session, and the session itself (to touch it). The audience
   * comes from the kind of credential, checked against the route's before any lookup.
   */
  private async authenticate(
    request: Request,
    adminPath: boolean,
    allowed: readonly SessionAudience[],
  ): Promise<Authenticated> {
    const credential = readSessionCredential(
      { authorization: request.headersDistinct.authorization, cookie: request.headers.cookie },
      this.cookies.names(),
      adminPath ? 'admin' : 'web',
    );
    if (credential.kind === 'none' || credential.kind === 'invalid') {
      throw new UnauthenticatedError();
    }
    const audience: SessionAudience = credential.kind === 'bearer' ? 'mobile' : credential.audience;
    if (!allowed.includes(audience)) {
      throw new UnauthenticatedError();
    }
    // A staff session presented as a Bearer fails here: the audience or the role does not match.
    const session = await this.sessions.resolve(credential.token, audience);
    if (session === null) {
      throw new UnauthenticatedError();
    }
    return { auth: authContextOfSession(session), session };
  }

  private async assertOnboarded(auth: AuthContext): Promise<void> {
    if (auth.diverId === null) {
      throw new ForbiddenError();
    }
    const status = await this.onboarding.statusOf(auth.diverId);
    if (status === 'profile-required') {
      throw new OnboardingRequiredError();
    }
    if (status === 'consent-required') {
      throw new ConsentRequiredError();
    }
  }

  private allowedRoles(
    context: ExecutionContext,
    audience: SessionAudience,
  ): readonly AccountRole[] {
    const roles = this.reflector.getAllAndOverride<readonly AccountRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    // The audience's roles when the route does not narrow them with `@Roles`.
    const audienceRoles: readonly AccountRole[] = AUDIENCE_ROLES[audience];
    // `@Roles` narrows the audience's roles, it never widens them (no diver on an admin route).
    return roles === undefined
      ? audienceRoles
      : roles.filter((role) => audienceRoles.includes(role));
  }

  private flag(context: ExecutionContext, key: string): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(key, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }
}
