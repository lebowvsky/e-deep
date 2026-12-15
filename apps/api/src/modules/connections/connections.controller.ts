import type {
  BlockListResponse,
  ConnectionsResponse,
  ConnectionView,
  ContactResponse,
  DiverSearchResponse,
  HandleResponse,
  InviteCodeResponse,
  InvitePreview,
} from '@e-deep/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Audiences } from '../../common/auth/audiences.decorator';
import { CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { routeIdPipe } from '../../common/validation/route-id-pipe';
import { BlocksService } from './blocks.service';
import { ConnectionsService } from './connections.service';
import { DiverActionThrottle } from './diver-action-throttle';
import {
  BuddyLinkRequestDto,
  DiverReferenceDto,
  DiverSearchQueryDto,
  HandleUpdateRequestDto,
  LinkedContactRequestDto,
} from './dto/connection-requests.dto';
import { HandlesService } from './handles.service';
import { InviteCodesService } from './invite-codes.service';

// Connections between divers (D77, docs/plans/buddy-connections.md §4). Every route needs a
// complete profile and the current consent (global guards); the reads serve a web or mobile
// session, every write the web only (`@Audiences('web')`, plan mobile-foundations §2.2). The diver always comes
// from `@CurrentDiverId()`. Nothing is logged: no token, no pseudo, no id. ⏱ = `DiverActionThrottle`.

/** My pseudo and my invitation code. */
@Controller('me')
export class MeConnectionsController {
  constructor(
    private readonly inviteCodes: InviteCodesService,
    private readonly handles: HandlesService,
  ) {}

  /** `GET /api/me/invite-code`: the link of my QR code, created on first use. */
  @Get('invite-code')
  inviteCode(@CurrentDiverId() diverId: DiverId): Promise<InviteCodeResponse> {
    return this.inviteCodes.linkOf(diverId);
  }

  /** `POST /api/me/invite-code/rotate`: a new code; the previous QR code stops working. */
  @Post('invite-code/rotate')
  @Audiences('web')
  @HttpCode(HttpStatus.OK)
  rotateInviteCode(@CurrentDiverId() diverId: DiverId): Promise<InviteCodeResponse> {
    return this.inviteCodes.rotate(diverId);
  }

  /** `PUT /api/me/handle`: my pseudo and whether the search finds me. */
  @Put('handle')
  @Audiences('web')
  updateHandle(
    @CurrentDiverId() diverId: DiverId,
    @Body() request: HandleUpdateRequestDto,
  ): Promise<HandleResponse> {
    return this.handles.update(diverId, request);
  }
}

/** An invitation opened from a QR code or a link. */
@Controller('invites')
export class InvitesController {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly throttle: DiverActionThrottle,
  ) {}

  /** ⏱ `GET /api/invites/:token`: who invites me; the same 404 for any token I cannot use. */
  @Get(':token')
  preview(
    @CurrentDiverId() diverId: DiverId,
    @Param('token') token: string,
  ): Promise<InvitePreview> {
    this.throttle.assertAllowed(diverId);
    return this.connections.preview(diverId, token);
  }

  /** ⏱ `POST /api/invites/:token/accept`: the connection, accepted at once (RG-46). */
  @Post(':token/accept')
  @Audiences('web')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentDiverId() diverId: DiverId,
    @Param('token') token: string,
  ): Promise<ConnectionView> {
    this.throttle.assertAllowed(diverId);
    return this.connections.acceptInvite(diverId, token);
  }
}

/** Search of a diver by exact pseudo. */
@Controller('divers')
export class DiverSearchController {
  constructor(
    private readonly connections: ConnectionsService,
    private readonly throttle: DiverActionThrottle,
  ) {}

  /** ⏱ `GET /api/divers/search?handle=`: 0 or 1 result. */
  @Get('search')
  search(
    @CurrentDiverId() diverId: DiverId,
    @Query() query: DiverSearchQueryDto,
  ): Promise<DiverSearchResponse> {
    this.throttle.assertAllowed(diverId);
    return this.connections.search(diverId, query.handle);
  }
}

/** My connections and requests, and the contacts created from them. */
@Controller('connections')
export class ConnectionsController {
  constructor(private readonly connections: ConnectionsService) {}

  /** `GET /api/connections`. */
  @Get()
  list(@CurrentDiverId() diverId: DiverId): Promise<ConnectionsResponse> {
    return this.connections.list(diverId);
  }

  /** `POST /api/connections/requests`: 201 for a new request, 200 for an existing state. */
  @Post('requests')
  @Audiences('web')
  async request(
    @CurrentDiverId() diverId: DiverId,
    @Body() request: DiverReferenceDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ConnectionView> {
    const { created, connection } = await this.connections.request(diverId, request.diverId);
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return connection;
  }

  /** `POST /api/connections/:diverId/accept`. */
  @Post(':diverId/accept')
  @Audiences('web')
  @HttpCode(HttpStatus.OK)
  accept(
    @CurrentDiverId() diverId: DiverId,
    @Param('diverId', routeIdPipe()) otherId: string,
  ): Promise<ConnectionView> {
    return this.connections.accept(diverId, otherId);
  }

  /** `DELETE /api/connections/:diverId`: refuse, cancel or break (RG-47). */
  @Delete(':diverId')
  @Audiences('web')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentDiverId() diverId: DiverId,
    @Param('diverId', routeIdPipe()) otherId: string,
  ): Promise<void> {
    await this.connections.remove(diverId, otherId);
  }

  /** `POST /api/connections/:diverId/contact`: 201 for a new linked contact, 200 for the existing one. */
  @Post(':diverId/contact')
  @Audiences('web')
  async createContact(
    @CurrentDiverId() diverId: DiverId,
    @Param('diverId', routeIdPipe()) otherId: string,
    @Body() request: LinkedContactRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ContactResponse> {
    const { created, contact } = await this.connections.createContact(diverId, otherId, request);
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return contact;
  }
}

/** The divers I blocked. */
@Controller('blocks')
export class BlocksController {
  constructor(private readonly blocks: BlocksService) {}

  /** `GET /api/blocks`. */
  @Get()
  list(@CurrentDiverId() diverId: DiverId): Promise<BlockListResponse> {
    return this.blocks.list(diverId);
  }

  /** `POST /api/blocks`: 204, idempotent. */
  @Post()
  @Audiences('web')
  @HttpCode(HttpStatus.NO_CONTENT)
  async block(
    @CurrentDiverId() diverId: DiverId,
    @Body() request: DiverReferenceDto,
  ): Promise<void> {
    await this.blocks.block(diverId, request.diverId);
  }

  /** `DELETE /api/blocks/:diverId`: 204, idempotent. */
  @Delete(':diverId')
  @Audiences('web')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unblock(
    @CurrentDiverId() diverId: DiverId,
    @Param('diverId', routeIdPipe()) blockedId: string,
  ): Promise<void> {
    await this.blocks.unblock(diverId, blockedId);
  }
}

/** The link of one of my contacts to a connection (RG-45). */
@Controller('buddies')
export class BuddyLinksController {
  constructor(private readonly connections: ConnectionsService) {}

  /** `PUT /api/buddies/:id/link`. */
  @Put(':id/link')
  @Audiences('web')
  link(
    @CurrentDiverId() diverId: DiverId,
    @Param('id', routeIdPipe()) buddyId: string,
    @Body() request: BuddyLinkRequestDto,
  ): Promise<ContactResponse> {
    return this.connections.link(diverId, buddyId, request.diverId);
  }
}
