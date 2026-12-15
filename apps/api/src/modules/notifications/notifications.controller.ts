import type { NotificationCountResponse } from '@e-deep/shared';
import { Controller, Get } from '@nestjs/common';
import { CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { NotificationsService } from './notifications.service';

/**
 * The bell of the current diver (D81): web or mobile session (D52), complete profile and current consent (global
 * guards; the `SessionGuard` marks the answer `Cache-Control: no-store`).
 */
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** `GET /api/notifications/count`: `{ proposals, connectionRequests }`. */
  @Get('count')
  count(@CurrentDiverId() diverId: DiverId): Promise<NotificationCountResponse> {
    return this.notifications.count(diverId);
  }
}
