import { SetMetadata } from '@nestjs/common';

export const NATIVE_CLIENT_KEY = 'auth:nativeClient';

/**
 * Marks a route a native app reaches without any credential yet, so without `Sec-Fetch-Site`,
 * `Origin` nor Bearer (D52): the `OriginGuard` lets an unsafe method through when both headers are
 * absent. Only the mobile login carries it: a browser always sends `Origin` on a cross-site unsafe
 * request, and a present `Sec-Fetch-Site` must still be `same-origin`.
 */
export const NativeClient = (): ClassDecorator & MethodDecorator =>
  SetMetadata(NATIVE_CLIENT_KEY, true);
