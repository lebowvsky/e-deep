import type { InviteCodeResponse } from '@e-deep/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { lockKeyForTransaction } from '../../common/database/advisory-lock';
import { normalizeUuid } from '../../common/ids/uuid';
import { INVITE_SETTINGS, type InviteSettings } from './connections-settings';
import { DiverInviteCode } from './diver-invite-code.entity';
import { inviteTokenHash, inviteTokenOf, isInviteTokenShaped } from './invite-token';

/**
 * Invitation codes (D-49, D78, RG-50): one per diver, created the first time it is shown, permanent
 * until rotated. The token is recomputed from the key, the diver and the version, never stored;
 * a scanned token is found back by its SHA-256. Never logs a token.
 */
@Injectable()
export class InviteCodesService {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(INVITE_SETTINGS) private readonly settings: InviteSettings,
  ) {}

  /** `GET /api/me/invite-code`: the link of the diver's QR code, created on first use. */
  async linkOf(diverId: string): Promise<InviteCodeResponse> {
    const code = await this.dataSource.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .insert()
        .into(DiverInviteCode)
        .values({ diverId, version: 1, tokenHash: this.hashOf(diverId, 1) })
        .orIgnore()
        .execute();
      return manager.findOneByOrFail(DiverInviteCode, { diverId });
    });
    return this.toResponse(code);
  }

  /** `POST /api/me/invite-code/rotate`: a new version; the previous QR code stops working. */
  async rotate(diverId: string): Promise<InviteCodeResponse> {
    const code = await this.dataSource.transaction(async (manager) => {
      await lockKeyForTransaction(manager, `invite-code:${normalizeUuid(diverId)}`);
      const current = await manager.findOneBy(DiverInviteCode, { diverId });
      const version = (current?.version ?? 0) + 1;
      await manager.upsert(
        DiverInviteCode,
        { diverId, version, tokenHash: this.hashOf(diverId, version), issuedAt: new Date() },
        ['diverId'],
      );
      return manager.findOneByOrFail(DiverInviteCode, { diverId });
    });
    return this.toResponse(code);
  }

  /**
   * The diver whose current code is `token`, or `null` (malformed, unknown or regenerated token:
   * a hash of an older version is no longer stored).
   */
  async ownerOfIn(manager: EntityManager, token: string): Promise<string | null> {
    if (!isInviteTokenShaped(token)) {
      return null;
    }
    const code = await manager.findOneBy(DiverInviteCode, { tokenHash: inviteTokenHash(token) });
    return code?.diverId ?? null;
  }

  private hashOf(diverId: string, version: number): Buffer {
    return inviteTokenHash(inviteTokenOf(this.settings.tokenKey, diverId, version));
  }

  private toResponse(code: DiverInviteCode): InviteCodeResponse {
    const token = inviteTokenOf(this.settings.tokenKey, code.diverId, code.version);
    return { url: `${this.settings.webPublicUrl}/invite/${token}` };
  }
}
