import { AccessControlModule } from './common/auth/access-control.module';
import { SyncSettingsModule } from './common/sync/sync-settings.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { AuthHttpModule } from './modules/auth/auth-http.module';
import { AuthModule } from './modules/auth/auth.module';
import { BuddiesModule } from './modules/buddies/buddies.module';
import { ConnectionsModule } from './modules/connections/connections.module';
import { ConsentsModule } from './modules/consents/consents.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { CertificationLevelsModule } from './modules/certification-levels/certification-levels.module';
import { DiveSharesModule } from './modules/dive-shares/dive-shares.module';
import { DiveSitesModule } from './modules/dive-sites/dive-sites.module';
import { DiversModule } from './modules/divers/divers.module';
import { DivesModule } from './modules/dives/dives.module';
import { HealthModule } from './modules/health/health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { SyncModule } from './modules/sync/sync.module';

/**
 * Every module of the application but the infrastructure (`ConfigModule.forRoot`, which reads and
 * validates `.env` as soon as `app.module.ts` is imported, and `DatabaseModule`). `AppModule`
 * imports them; the route inventory test mounts exactly these on a fake infrastructure, so a route
 * added to any of them is inventoried.
 */
export const APPLICATION_MODULES = [
  SyncSettingsModule,
  HealthModule,
  CertificationLevelsModule,
  DiversModule,
  DiveSitesModule,
  BuddiesModule,
  ConnectionsModule,
  DivesModule,
  DiveSharesModule,
  NotificationsModule,
  DashboardModule,
  AccountsModule,
  AuthModule,
  AuthHttpModule,
  ConsentsModule,
  SyncModule,
  // The global guards (`APP_GUARD`): `OriginGuard`, `JsonBodyGuard`, then `SessionGuard`.
  AccessControlModule,
];
