import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * The bell's counter (D81): a read model over `dive_shares` and `diver_connections`, in SQL, on the
 * global `DataSource`. Imports no other feature module.
 */
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
