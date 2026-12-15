import 'reflect-metadata';
import { Controller, Get, type Type } from '@nestjs/common';
import { DiscoveryModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AccessMetadataCheck } from './access-metadata.check';
import { Audiences } from './audiences.decorator';
import { Public } from './public.decorator';
import { Roles } from './roles.decorator';

@Controller('health')
@Public()
class PublicController {
  @Get()
  check(): void {}
}

@Controller('admin/me')
@Roles('admin')
class RolesController {
  @Get()
  me(): void {}
}

@Controller('mixed')
@Public()
class MixedController {
  @Get()
  @Roles('support')
  contradictory(): void {}
}

@Controller('dashboard')
@Audiences('web')
class WebOnlyController {
  @Get()
  summary(): void {}

  @Get('sync')
  @Audiences('mobile')
  pull(): void {}
}

@Controller('health')
@Public()
class PublicAudiencesController {
  @Get()
  @Audiences('mobile')
  check(): void {}
}

@Controller('Admin/me')
class AdminAudiencesController {
  @Get()
  me(): void {}

  @Get('accounts')
  @Audiences('web')
  accounts(): void {}
}

@Controller('admin/dives')
@Audiences('mobile')
class AdminClassAudiencesController {
  @Get()
  list(): void {}
}

async function boot(...controllers: Type[]): Promise<void> {
  const moduleRef = await Test.createTestingModule({
    imports: [DiscoveryModule],
    controllers,
    providers: [AccessMetadataCheck],
  }).compile();
  await moduleRef.init();
  await moduleRef.close();
}

describe('AccessMetadataCheck', () => {
  it('boots with public routes and role routes kept apart', async () => {
    await expect(boot(PublicController, RolesController)).resolves.toBeUndefined();
  });

  it('boots with @Audiences on non-admin session routes', async () => {
    await expect(
      boot(PublicController, RolesController, WebOnlyController),
    ).resolves.toBeUndefined();
  });

  it('fails the boot on a route both @Public() and @Audiences(), naming it', async () => {
    await expect(boot(PublicAudiencesController)).rejects.toThrow(
      '@Public() and @Audiences() on the same route: PublicAudiencesController.check',
    );
  });

  it.each([
    [AdminAudiencesController, 'AdminAudiencesController.accounts'],
    [AdminClassAudiencesController, 'AdminClassAudiencesController.list'],
  ])('fails the boot on @Audiences() on an admin route (%p)', async (controller, name) => {
    await expect(boot(controller)).rejects.toThrow(
      `@Audiences() on an /api/admin/* route: ${name}`,
    );
  });

  it('fails the boot on a route both @Public() and @Roles(), naming it', async () => {
    await expect(boot(PublicController, MixedController)).rejects.toThrow(
      '@Public() and @Roles() on the same route: MixedController.contradictory',
    );
  });
});
