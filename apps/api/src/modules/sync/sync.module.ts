import { Module } from '@nestjs/common';
import { BuddiesModule } from '../buddies/buddies.module';
import { CertificationLevelsModule } from '../certification-levels/certification-levels.module';
import { DiveSitesModule } from '../dive-sites/dive-sites.module';
import { DivesModule } from '../dives/dives.module';
import { SyncPullService } from './sync-pull.service';
import { SyncController } from './sync.controller';
import { SyncThrottle } from './sync-throttle';

/**
 * `/api/sync/*` (D54, D-39 to D-45): the pull, over the services of the synchronised tables. The
 * settings (purge horizon) come from the global `SyncSettingsModule`.
 */
@Module({
  imports: [DiveSitesModule, BuddiesModule, DivesModule, CertificationLevelsModule],
  controllers: [SyncController],
  providers: [SyncPullService, { provide: SyncThrottle, useFactory: () => new SyncThrottle() }],
})
export class SyncModule {}
