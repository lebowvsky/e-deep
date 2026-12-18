import type { SyncPullResponse } from '@e-deep/shared';
import { Controller, Get, Query } from '@nestjs/common';
import type { AuthContext } from '../../common/auth/auth-context';
import { Audiences } from '../../common/auth/audiences.decorator';
import { CurrentAuth, CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { parseSyncPullQuery } from './sync-pull-query';
import { SyncPullService } from './sync-pull.service';
import { SyncThrottle } from './sync-throttle';

/**
 * The offline synchronisation of the mobile app (D54): its only way to write, and its bulk read.
 * Mobile audience only; a complete profile and the current consent are required (global guards).
 * Every answer is `no-store` (`SessionGuard`). Nothing is logged: no cursor, no id, no content.
 */
@Controller('sync')
@Audiences('mobile')
export class SyncController {
  constructor(
    private readonly pulls: SyncPullService,
    private readonly throttle: SyncThrottle,
  ) {}

  /**
   * `GET /api/sync/pull?v=1&cursor=&limit=`: one page (D-40). The rate limit comes first, then the
   * protocol version (`409 client-outdated` before any `400`, D-44), then the cursor and the limit.
   * The query is read by `parseSyncPullQuery`, not by a DTO: the global `ValidationPipe` would
   * answer before the rate limit and the version.
   */
  @Get('pull')
  pull(
    @CurrentAuth() auth: AuthContext,
    @CurrentDiverId() diverId: DiverId,
    @Query() query: Record<string, unknown>,
  ): Promise<SyncPullResponse> {
    this.throttle.assertPullAllowed(auth.sessionId);
    const { cursor, limit } = parseSyncPullQuery(query);
    return this.pulls.pull(diverId, cursor, limit);
  }
}
