import type { MobileLoginRequest } from '@e-deep/shared';
import { IsEmailAddress, IsPasswordInput } from './credential-rules';

/**
 * Body of `POST /api/mobile/auth/login` (D51): the web login without `rememberMe`, a mobile session
 * is always long (D53). The global pipe forbids undeclared properties, so a `rememberMe` sent by
 * the app is a `400` (`_unknown`), as on the admin login.
 */
export class MobileLoginRequestDto implements MobileLoginRequest {
  @IsEmailAddress()
  email: string;

  @IsPasswordInput()
  password: string;
}
