import { SetMetadata } from '@nestjs/common';
import type { DiverAudience } from '../../modules/auth/session-audiences';

export const AUDIENCES_KEY = 'auth:audiences';

/**
 * Narrows the audiences of a non-admin route (or of every route of a controller, the handler's
 * declaration winning as with `@Roles`), D52. Without it, a non-admin route serves the web cookie
 * and the mobile Bearer alike; with it, a credential of another audience answers `401
 * unauthenticated`. Refused at boot (`AccessMetadataCheck`) on a `@Public()` route, which reads no
 * credential, and on an `/api/admin/*` route, whose audience is the path's.
 */
export const Audiences = (
  ...audiences: readonly [DiverAudience, ...DiverAudience[]]
): ClassDecorator & MethodDecorator => SetMetadata(AUDIENCES_KEY, audiences);
