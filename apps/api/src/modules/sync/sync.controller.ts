import type { SyncPullResponse, SyncPushResponse } from '@e-deep/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import type { AuthContext } from '../../common/auth/auth-context';
import { Audiences } from '../../common/auth/audiences.decorator';
import { CurrentAuth, CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { parseSyncPullQuery } from './sync-pull-query';
import { SyncPullService } from './sync-pull.service';
import { parseSyncPushRequest } from './sync-push-request';
import { SyncPushGate } from './sync-push-gate';
import { SyncPushService } from './sync-push.service';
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
    private readonly pushes: SyncPushService,
    private readonly throttle: SyncThrottle,
    private readonly pushGate: SyncPushGate,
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

  /**
   * `POST /api/sync/push`: a batch of 1 to 25 changes, one result each, in order (D-39), `200`
   * whatever the results. The rate limit comes first, then one push in flight per diver
   * (`SyncPushGate`, `429`: a refused push costs nothing), then the protocol version (`409
   * client-outdated` before any `400`, D-44), then the envelope (`400`, its depth included), then
   * the purge horizon (`409 full-sync-required`). The body is read by `parseSyncPushRequest`, not by a DTO: the global
   * `ValidationPipe` would answer before the rate limit and the version. Each record is validated
   * on its own by the service (an `invalid` result, never a `400`). Body limit and JSON media type:
   * `configureApp`.
   */
  @Post('push')
  @HttpCode(HttpStatus.OK)
  push(
    @CurrentAuth() auth: AuthContext,
    @CurrentDiverId() diverId: DiverId,
    @Body() body: unknown,
  ): Promise<SyncPushResponse> {
    this.throttle.assertPushAllowed(auth.sessionId);
    return this.pushGate.run(diverId, () => this.pushes.push(diverId, parseSyncPushRequest(body)));
  }
}
