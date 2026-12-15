import type { ShareListResponse, SharePrefill } from '@e-deep/shared';
import { Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Audiences } from '../../common/auth/audiences.decorator';
import { CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { routeIdPipe } from '../../common/validation/route-id-pipe';
import { SharesService } from './shares.service';

/**
 * Dive proposals received by the current diver (D80): complete profile and current consent (global
 * guards); read by a web or mobile session, declined from the web only (`@Audiences('web')`: the
 * app writes through the sync alone, plan mobile-foundations §2.2). Accepting one is recording one's own dive: `POST /api/dives` with
 * `fromShareId`. Another diver's proposal answers the same 404 as an unknown one.
 */
@Controller('shares')
export class SharesController {
  constructor(private readonly shares: SharesService) {}

  /** `GET /api/shares`. */
  @Get()
  list(@CurrentDiverId() diverId: DiverId): Promise<ShareListResponse> {
    return this.shares.list(diverId);
  }

  /** `GET /api/shares/:id`: the pre-filling of the form. */
  @Get(':id')
  prefill(
    @CurrentDiverId() diverId: DiverId,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SharePrefill> {
    return this.shares.prefill(diverId, id);
  }

  /** `POST /api/shares/:id/decline`: 204, idempotent; 409 `share-unavailable` once accepted. */
  @Post(':id/decline')
  @Audiences('web')
  @HttpCode(HttpStatus.NO_CONTENT)
  async decline(
    @CurrentDiverId() diverId: DiverId,
    @Param('id', routeIdPipe()) id: string,
  ): Promise<void> {
    await this.shares.decline(diverId, id);
  }
}
