import 'reflect-metadata';
import { Controller, Get } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { DiverAudience } from '../../modules/auth/session-audiences';
import { AUDIENCES_KEY, Audiences } from './audiences.decorator';
import { allowedAudiencesOf, isAdminPath, routePath, type RouteTarget } from './route-audience';

@Controller('/Admin/')
class AdminController {
  @Get('/me/')
  me(): void {}
}

@Controller('dashboard')
@Audiences('web')
class WebOnlyController {
  @Get()
  inherited(): void {}

  @Get('sync')
  @Audiences('mobile')
  overridden(): void {}
}

@Controller('dives')
class SharedController {
  @Get()
  shared(): void {}

  @Get('pull')
  @Audiences('mobile')
  mobileOnly(): void {}
}

type Route = readonly [controller: RouteTarget, method: string];

function handlerOf(controller: RouteTarget, method: string): RouteTarget {
  const prototype: unknown = Reflect.get(controller, 'prototype');
  const handler: unknown =
    typeof prototype === 'object' && prototype !== null ? Reflect.get(prototype, method) : null;
  if (typeof handler !== 'function') {
    throw new Error('No handler');
  }
  return handler;
}

describe('isAdminPath', () => {
  it.each([
    ['admin/me', true],
    ['Admin/me', true],
    ['ADMIN', true],
    ['dives/:id', false],
    ['administrators', false],
    ['me/admin', false],
    ['', false],
  ])('%p → %s', (path, admin) => {
    expect(isAdminPath(path)).toBe(admin);
  });
});

describe('allowedAudiencesOf', () => {
  it.each(['admin/me', 'Admin/accounts', 'ADMIN'])('%p: the admin audience only', (path) => {
    expect(allowedAudiencesOf({ path, declared: undefined })).toEqual(['admin']);
  });

  it.each(['dives/:id', 'me', 'administrators', 'me/admin', ''])(
    '%p without @Audiences: shared by the web and the mobile',
    (path) => {
      expect(allowedAudiencesOf({ path, declared: undefined })).toEqual(['web', 'mobile']);
    },
  );

  it.each<[DiverAudience[]]>([[['web']], [['mobile']], [['web', 'mobile']]])(
    '@Audiences(%p) narrows a non-admin route',
    (declared) => {
      expect(allowedAudiencesOf({ path: 'dashboard', declared })).toEqual(declared);
    },
  );

  it.each(['admin/me', 'Admin/me'])('refuses @Audiences on %p (fail closed)', (path) => {
    expect(() => allowedAudiencesOf({ path, declared: ['web'] })).toThrow(
      '@Audiences() is not allowed on an /api/admin/* route',
    );
  });
});

describe('@Audiences metadata', () => {
  const reflector = new Reflector();

  it.each<[string, Route, readonly string[]]>([
    ['on the class only', [WebOnlyController, 'inherited'], ['web']],
    ['on the handler only', [SharedController, 'mobileOnly'], ['mobile']],
    ['on both: the handler wins', [WebOnlyController, 'overridden'], ['mobile']],
    ['on neither: shared', [SharedController, 'shared'], ['web', 'mobile']],
  ])('%s', (_case, [controller, method], expected) => {
    const handler = handlerOf(controller, method);
    const path = routePath(reflector, controller, handler);
    const declared = reflector.getAllAndOverride<readonly DiverAudience[] | undefined>(
      AUDIENCES_KEY,
      [handler, controller],
    );

    expect(allowedAudiencesOf({ path, declared })).toEqual(expected);
  });
});

describe('routePath', () => {
  it('joins the controller and handler paths without empty segments', () => {
    expect(routePath(new Reflector(), AdminController, handlerOf(AdminController, 'me'))).toBe(
      'Admin/me',
    );
  });
});
