import { PATH_METADATA } from '@nestjs/common/constants';
import type { Reflector } from '@nestjs/core';
import type { DiverAudience, SessionAudience } from '../../modules/auth/session-audiences';

/** First path segment of every back-office route (`/api/admin/*`, D37). */
const ADMIN_SEGMENT = 'admin';

/** A controller class or a handler method: what `Reflector.get` reads the metadata of. */
export type RouteTarget = Parameters<Reflector['get']>[1];

/**
 * Path of a route relative to the global prefix, from the Nest metadata of its controller and
 * handler (`'admin/me'`, `'dives/:id'`). Read from the code, never from the request URL, so a
 * crafted URL cannot change the audience.
 *
 * @throws {Error} for a controller or handler declaring several paths: they could mix audiences,
 *   so the guard refuses to guess (a generic 500, fail closed).
 */
export function routePath(
  reflector: Reflector,
  controller: RouteTarget,
  handler: RouteTarget,
): string {
  return [controller, handler]
    .map((target) => reflector.get<unknown>(PATH_METADATA, target))
    .map(singlePath)
    .flatMap((part) => part.split('/'))
    .filter((segment) => segment !== '')
    .join('/');
}

/**
 * True for a back-office route (`/api/admin/*`, D37). Compared case-insensitively, as Express
 * routes: `@Controller('Admin/x')` serves `/api/admin/x`.
 */
export function isAdminPath(path: string): boolean {
  return path.split('/')[0]?.toLowerCase() === ADMIN_SEGMENT;
}

/** What decides the audiences of a route: its declared path and its `@Audiences` metadata. */
export interface RouteAudienceDeclaration {
  /** Path relative to the global prefix (`routePath`). */
  readonly path: string;
  /** `@Audiences(...)` of the handler, else of its controller; `undefined` without it. */
  readonly declared: readonly DiverAudience[] | undefined;
}

/** Both diver audiences: a non-admin route without `@Audiences` is shared (D52). */
const SHARED_AUDIENCES: readonly SessionAudience[] = ['web', 'mobile'];
const ADMIN_AUDIENCES: readonly SessionAudience[] = ['admin'];

/**
 * The session audiences a route accepts (D37, D52): `/api/admin/*` the admin one only; any other
 * path its `@Audiences(...)` when declared, else the web and the mobile ones. The credential then
 * picks one of them (web cookie, mobile Bearer, admin cookie): the path never selects the mobile
 * audience by itself.
 *
 * @throws {Error} for `@Audiences` on an admin path (refused at boot by `AccessMetadataCheck`;
 *   here too, fail closed, rather than letting a diver audience reach the back office).
 */
export function allowedAudiencesOf(route: RouteAudienceDeclaration): readonly SessionAudience[] {
  if (isAdminPath(route.path)) {
    if (route.declared !== undefined) {
      throw new Error('@Audiences() is not allowed on an /api/admin/* route');
    }
    return ADMIN_AUDIENCES;
  }
  return route.declared ?? SHARED_AUDIENCES;
}

function singlePath(metadata: unknown): string {
  if (metadata === undefined) {
    return '';
  }
  if (typeof metadata === 'string') {
    return metadata;
  }
  if (Array.isArray(metadata) && metadata.length === 1) {
    const only: unknown = metadata[0];
    if (typeof only === 'string') {
      return only;
    }
  }
  throw new Error('Unsupported route path metadata: one string path per controller and handler');
}
