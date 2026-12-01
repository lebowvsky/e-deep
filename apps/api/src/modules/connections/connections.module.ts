import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { AppConfigService } from '../../config/app-config.service';
import { BuddiesModule } from '../buddies/buddies.module';
import { BlocksService } from './blocks.service';
import {
  BlocksController,
  BuddyLinksController,
  ConnectionsController,
  DiverSearchController,
  InvitesController,
  MeConnectionsController,
} from './connections.controller';
import { INVITE_SETTINGS, type InviteSettings } from './connections-settings';
import { ConnectionsService } from './connections.service';
import { DiverActionThrottle } from './diver-action-throttle';
import { DiverBlock } from './diver-block.entity';
import { DiverConnection } from './diver-connection.entity';
import { DiverInviteCode } from './diver-invite-code.entity';
import { HandlesService } from './handles.service';
import { InviteCodesService } from './invite-codes.service';
import { parseInviteTokenKey } from './invite-token';

/**
 * Connections between divers (D77, D78, docs/plans/buddy-connections.md lot 1): pseudo, invitation
 * code, connections, blocks and the link of a contact to a connection. Grants no access to the
 * dives (RG-10).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([DiverInviteCode, DiverConnection, DiverBlock]),
    BuddiesModule,
  ],
  controllers: [
    MeConnectionsController,
    InvitesController,
    DiverSearchController,
    ConnectionsController,
    BlocksController,
    BuddyLinksController,
  ],
  providers: [
    {
      provide: INVITE_SETTINGS,
      inject: [ConfigService],
      useFactory: (config: AppConfigService): InviteSettings => {
        const tokenKey = parseInviteTokenKey(config.get('INVITE_TOKEN_KEY', { infer: true }));
        if (tokenKey === null) {
          // Unreachable: the environment is validated at boot. The value is never logged.
          throw new Error('INVITE_TOKEN_KEY is not a valid key');
        }
        return { tokenKey, webPublicUrl: config.get('WEB_PUBLIC_URL', { infer: true }) };
      },
    },
    // One instance per process (in-memory buckets, like the sign-in, D35).
    { provide: DiverActionThrottle, useFactory: () => new DiverActionThrottle() },
    InviteCodesService,
    HandlesService,
    ConnectionsService,
    BlocksService,
  ],
})
export class ConnectionsModule {}
