import type { BlockListResponse } from '@e-deep/shared';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { lockKeyForTransaction } from '../../common/database/advisory-lock';
import { queryRows } from '../../common/database/query-rows';
import { isSameUuid } from '../../common/ids/uuid';
import { Diver } from '../divers/diver.entity';
import { ConnectionsService } from './connections.service';
import { diverNotFound, toDiverCard } from './diver-card';
import { DiverBlock } from './diver-block.entity';
import { orderedPair } from './ordered-pair';

interface BlockRow {
  created_at: Date;
  id: string;
  first_name: string;
  last_name: string | null;
  avatar_url: string | null;
}

/**
 * Blocks (D-50, RG-48): blocking breaks the connection first (RG-47), then hides each diver from the
 * other (requests, invitations, search). The blocked diver is never told: they get the answers of
 * an unknown diver. Unblocking restores nothing.
 */
@Injectable()
export class BlocksService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly connections: ConnectionsService,
  ) {}

  /**
   * `POST /api/blocks`. Idempotent.
   *
   * @throws {NotFoundException} (`diverNotFound`) for an unknown diver or myself.
   */
  async block(me: string, blockedId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      if (isSameUuid(me, blockedId) || !(await manager.existsBy(Diver, { id: blockedId }))) {
        throw diverNotFound();
      }
      const pair = orderedPair(me, blockedId);
      await lockKeyForTransaction(manager, `connection:${pair.diverAId}:${pair.diverBId}`);
      await this.connections.breakIn(manager, me, blockedId);
      await manager
        .createQueryBuilder()
        .insert()
        .into(DiverBlock)
        .values({ blockerId: me, blockedId })
        .orIgnore()
        .execute();
    });
  }

  /** `DELETE /api/blocks/:diverId`. Idempotent; recreates no connection. */
  async unblock(me: string, blockedId: string): Promise<void> {
    await this.dataSource.manager.delete(DiverBlock, { blockerId: me, blockedId });
  }

  /** `GET /api/blocks`: the divers I blocked, newest first. */
  async list(me: string): Promise<BlockListResponse> {
    const rows = await queryRows<BlockRow>(
      this.dataSource,
      `SELECT b.created_at, d.id, d.first_name, d.last_name, d.avatar_url
         FROM diver_blocks b JOIN divers d ON d.id = b.blocked_id
        WHERE b.blocker_id = $1
        ORDER BY b.created_at DESC, d.id`,
      [me],
    );
    return {
      blocked: rows.map((row) => ({
        diver: toDiverCard({
          id: row.id,
          firstName: row.first_name,
          lastName: row.last_name,
          avatarUrl: row.avatar_url,
        }),
        blockedAt: row.created_at.toISOString(),
      })),
    };
  }
}
