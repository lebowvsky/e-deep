import type { NestExpressApplication } from '@nestjs/platform-express';
import { LogSafeExceptionFilter } from './common/filters/log-safe-exception.filter';
import { keepMiddlewareErrorsUnmapped } from './common/filters/raw-middleware-errors';
import { createValidationPipe } from './common/validation/validation-pipe';

export const GLOBAL_PREFIX = 'api';

/**
 * Largest JSON body accepted (D54): a sync push of 25 complete dives fits. Larger: `413
 * payload-too-large`, answered by `LogSafeExceptionFilter` (`keepMiddlewareErrorsUnmapped`).
 */
export const JSON_BODY_LIMIT = '100kb';

export interface AppSettings {
  /** Number of reverse-proxy hops Express trusts for `req.ip` / `req.protocol`. */
  readonly trustProxy: number;
}

/**
 * HTTP setup shared by `main.ts` and the e2e tests, so tests exercise the real pipeline. No CORS:
 * each front serves the API on its own origin (D34), and the `OriginGuard` checks the unsafe
 * requests.
 */
export function configureApp(app: NestExpressApplication, { trustProxy }: AppSettings): void {
  // Do not advertise the framework.
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  app.setGlobalPrefix(GLOBAL_PREFIX);
  // Explicit rather than Express's default (the same 100 kB). Registered before `init()`, under the
  // name Nest looks for (`jsonParser`): Nest then adds its urlencoded parser only, never a second
  // JSON one.
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new LogSafeExceptionFilter(app.getHttpAdapter()));
  keepMiddlewareErrorsUnmapped(app);
}
