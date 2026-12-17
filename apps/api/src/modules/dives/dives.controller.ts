import type { DiveDetail, DiveLogResponse, DiveWriteResponse } from '@e-deep/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Audiences } from '../../common/auth/audiences.decorator';
import { CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { validationFailed } from '../../common/validation/field-errors';
import { routeIdPipe } from '../../common/validation/route-id-pipe';
import { DiveLogService } from './dive-log.service';
import { DiveWriteService } from './dive-write.service';
import { DiveWriteRequestDto } from './dto/dive-write-request.dto';
import { requestConsistencyErrors } from './dto/validators/request-consistency';

/**
 * Dive log of the current diver: complete profile (global `SessionGuard`); read by a web or
 * mobile session, written from the web only (`@Audiences('web')`: the app writes through the sync
 * alone, plan mobile-foundations §2.2). The owner
 * always comes from `@CurrentDiverId()`, never from the request.
 */
@Controller('dives')
export class DivesController {
  constructor(
    private readonly diveLogService: DiveLogService,
    private readonly diveWriteService: DiveWriteService,
  ) {}

  /** `GET /api/dives`: every live dive of the current diver, latest first. */
  @Get()
  findAll(@CurrentDiverId() diverId: DiverId): Promise<DiveLogResponse> {
    return this.diveLogService.findAll(diverId);
  }

  /** `GET /api/dives/:id`: one live dive of the current diver, by event id (404 otherwise). */
  @Get(':id')
  findOne(
    @CurrentDiverId() diverId: DiverId,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DiveDetail> {
    return this.diveLogService.findOne(diverId, id);
  }

  /**
   * `POST /api/dives`: creates a dive with its new site and buddies (201). The same creation
   * received again answers 200 with the same body (D-24).
   */
  @Post()
  @Audiences('web')
  async create(
    @CurrentDiverId() diverId: DiverId,
    @Body() request: DiveWriteRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DiveWriteResponse> {
    assertConsistent(request);
    const { outcome, saved } = await this.diveWriteService.create(diverId, request);
    response.status(outcome === 'created' ? HttpStatus.CREATED : HttpStatus.OK);
    return saved;
  }

  /** `PUT /api/dives/:id`: replaces a live dive of the current diver as a whole (404 otherwise). */
  @Put(':id')
  @Audiences('web')
  replace(
    @CurrentDiverId() diverId: DiverId,
    @Param('id', routeIdPipe()) id: string,
    @Body() request: DiveWriteRequestDto,
  ): Promise<DiveWriteResponse> {
    assertConsistent(request, id);
    return this.diveWriteService.replace(diverId, id, request);
  }

  /**
   * `DELETE /api/dives/:id` (D-43): deletes a dive of the current diver (204), again 204 once
   * deleted; 404 when absent or another diver's. Web only: the app deletes through the sync.
   */
  @Delete(':id')
  @Audiences('web')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentDiverId() diverId: DiverId,
    @Param('id', routeIdPipe()) id: string,
  ): Promise<void> {
    return this.diveWriteService.delete(diverId, id);
  }
}

function assertConsistent(request: DiveWriteRequestDto, routeId?: string): void {
  const fieldErrors = requestConsistencyErrors(request, routeId);
  if (Object.keys(fieldErrors).length > 0) {
    throw validationFailed(fieldErrors);
  }
}
