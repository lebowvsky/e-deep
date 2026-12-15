import type { MobileLoginResponse } from '@e-deep/shared';
import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AllowIncompleteProfile } from '../../common/auth/allow-incomplete-profile.decorator';
import type { AuthContext } from '../../common/auth/auth-context';
import { Audiences } from '../../common/auth/audiences.decorator';
import { clientIpKey } from '../../common/auth/client-ip';
import { CurrentAuth } from '../../common/auth/current-diver-id.decorator';
import { NativeClient } from '../../common/auth/native-client.decorator';
import { NoStoreGuard } from '../../common/auth/no-store.guard';
import { Public } from '../../common/auth/public.decorator';
import { SessionCookies } from '../../common/auth/session-cookie';
import { mobileToken, readSessionCredential } from '../../common/auth/session-credential';
import { MeService } from '../accounts/me.service';
import { diverIdOf } from './authenticated-account';
import { AuthenticationService } from './authentication.service';
import { MobileLoginRequestDto } from './dto/mobile-login-request.dto';

/**
 * Sign-in and sign-out of the mobile app (D51, D53): the session token travels in the body of the
 * login answer, then in `Authorization: Bearer edm_…`; these routes never write nor clear a cookie.
 * Every answer is `no-store` (`NoStoreGuard` on the public login, the `SessionGuard` on the
 * logout). Divers only: a staff account gets the same `invalid-credentials` as a wrong password.
 */
@Controller('mobile/auth')
@UseGuards(NoStoreGuard)
export class MobileAuthController {
  constructor(
    private readonly authentication: AuthenticationService,
    private readonly cookies: SessionCookies,
    private readonly me: MeService,
  ) {}

  /**
   * `POST /api/mobile/auth/login`: 200 with the token, its absolute expiry and the identity. The app
   * sends neither `Origin` nor `Sec-Fetch-Site` and has no credential yet: `@NativeClient()` lets it
   * through the `OriginGuard` (a browser's `Sec-Fetch-Site` must still be `same-origin`). Rotation:
   * a well-formed Bearer already presented is revoked with the login; anything else presented
   * (a cookie, a malformed header) is ignored, never revoked.
   */
  @Post('login')
  @Public()
  @NativeClient()
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() body: MobileLoginRequestDto,
    @Req() request: Request,
  ): Promise<MobileLoginResponse> {
    const { account, session } = await this.authentication.loginDiver({
      audience: 'mobile',
      email: body.email,
      password: body.password,
      ip: clientIpKey(request.ip),
      replacedTokens: this.presentedMobileTokens(request),
    });
    const me = await this.me.describeAccount(account.email, diverIdOf(account));
    return {
      token: mobileToken(session.token),
      expiresAt: session.expiresAt.toISOString(),
      me,
    };
  }

  /**
   * `POST /api/mobile/auth/logout`: 204, the caller's mobile session deleted (`logout`). Reachable
   * before onboarding and with a stale consent: signing out must always work.
   */
  @Post('logout')
  @Audiences('mobile')
  @AllowIncompleteProfile()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@CurrentAuth() auth: AuthContext): Promise<void> {
    await this.authentication.signOutSession(auth.accountId, auth.sessionId);
  }

  /** The bare token of a well-formed Bearer (prefix stripped by the shared reader), else none. */
  private presentedMobileTokens(request: Request): string[] {
    const credential = readSessionCredential(
      { authorization: request.headersDistinct.authorization, cookie: request.headers.cookie },
      this.cookies.names(),
      'web',
    );
    return credential.kind === 'bearer' ? [credential.token] : [];
  }
}
