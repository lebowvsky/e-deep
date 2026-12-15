import { Injectable, type OnModuleInit } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { AUDIENCES_KEY } from './audiences.decorator';
import { IS_PUBLIC_KEY } from './public.decorator';
import { isAdminPath, routePath } from './route-audience';
import { routeHandlers, type RouteHandler } from './route-handlers';
import { ROLES_KEY } from './roles.decorator';

/**
 * Fails the boot on a contradictory access declaration (on the handler or its controller):
 * - a route both `@Public()` and `@Roles(…)`, or `@Public()` and `@Audiences(…)`: the
 *   `SessionGuard` would serve it without a session, so the declaration would silently mean
 *   nothing;
 * - `@Audiences(…)` on an `/api/admin/*` route (D52): the path alone gives the admin audience.
 */
@Injectable()
export class AccessMetadataCheck implements OnModuleInit {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly reflector: Reflector,
  ) {}

  onModuleInit(): void {
    const handlers = routeHandlers(this.discovery, new MetadataScanner(), this.reflector);
    const rules: readonly [message: string, broken: (route: RouteHandler) => boolean][] = [
      [
        '@Public() and @Roles() on the same route',
        (route) => this.isPublic(route) && this.has(route, ROLES_KEY),
      ],
      [
        '@Public() and @Audiences() on the same route',
        (route) => this.isPublic(route) && this.has(route, AUDIENCES_KEY),
      ],
      [
        '@Audiences() on an /api/admin/* route',
        (route) =>
          this.has(route, AUDIENCES_KEY) &&
          isAdminPath(routePath(this.reflector, route.controller, route.handler)),
      ],
    ];
    for (const [message, broken] of rules) {
      const names = handlers
        .filter(broken)
        .map(({ controllerName, methodName }) => `${controllerName}.${methodName}`);
      if (names.length > 0) {
        throw new Error(`${message}: ${names.join(', ')}`);
      }
    }
  }

  private isPublic({ handler, controller }: RouteHandler): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
        handler,
        controller,
      ]) === true
    );
  }

  private has({ handler, controller }: RouteHandler, key: string): boolean {
    return this.reflector.getAllAndOverride<unknown>(key, [handler, controller]) !== undefined;
  }
}
