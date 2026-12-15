import type { DashboardResponse } from '@e-deep/shared';
import { Controller, Get } from '@nestjs/common';
import { Audiences } from '../../common/auth/audiences.decorator';
import { CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { DashboardService } from './dashboard.service';

/**
 * Dashboard of the current diver: web session only (the statistics stay on the web in the mobile
 * V1, D52, D59), complete profile (global `SessionGuard`).
 */
@Controller('dashboard')
@Audiences('web')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  /** `GET /api/dashboard`: dashboard of the current diver. */
  @Get()
  get(@CurrentDiverId() diverId: DiverId): Promise<DashboardResponse> {
    return this.dashboardService.getDashboard(diverId);
  }
}
