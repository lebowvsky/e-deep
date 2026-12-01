import type { ShareListResponse, SharePrefill, ShareTeamMember } from '@e-deep/shared';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { queryRows } from '../../common/database/query-rows';
import { ShareUnavailableError } from '../../common/errors/domain-errors';
import { isSameUuid } from '../../common/ids/uuid';
import type {
  CurrentStrength,
  EntryType,
  SeaState,
  SiteType,
  TimeOfDay,
  Weather,
} from '@e-deep/shared';
import { fromNullableNumeric } from '../dives/dive-contract.mapper';
import { lockShareIn } from './share-acceptance';

interface ShareSummaryRow {
  id: string;
  created_at: Date;
  started_at: Date;
  utc_offset_minutes: number;
  site_name: string;
  first_name: string;
  last_name: string | null;
  avatar_url: string | null;
}

interface SharePrefillRow {
  creator_id: string;
  first_name: string;
  last_name: string | null;
  avatar_url: string | null;
  started_at: Date;
  utc_offset_minutes: number;
  entry_type: EntryType | null;
  time_of_day: TimeOfDay | null;
  weather: Weather | null;
  air_temperature_c: string | null;
  sea_state: SeaState | null;
  current_strength: CurrentStrength | null;
  dive_center: string | null;
  site_name: string;
  site_locality: string | null;
  site_region: string | null;
  site_area: string | null;
  site_latitude: string | null;
  site_longitude: string | null;
  site_type: SiteType | null;
}

interface TeamRow {
  diver_id: string;
  first_name: string;
  last_name: string | null;
}

/**
 * Pending proposals of `$1` whose source event is alive, with the sender (its creator) and the
 * site (through the event's composite FK, like the dive log).
 */
const PENDING_SHARES = `
  FROM dive_shares s
  JOIN dive_events e ON e.id = s.source_event_id AND e.deleted_at IS NULL
  JOIN dive_sites site ON site.owner_id = e.creator_id AND site.id = e.site_id
  JOIN divers d ON d.id = e.creator_id
 WHERE s.recipient_id = $1 AND s.status = 'pending'`;

/** Same body for an unknown proposal and another diver's. */
export function shareNotFound(): NotFoundException {
  return new NotFoundException('Share not found');
}

/**
 * The recipient's side of the dive proposals (D80, RG-51 to RG-54): the inbox, the pre-filling of
 * a proposal and its refusal. Never a field of the sender's participation, observations or
 * contacts (D-46, RG-52). Nothing is logged.
 */
@Injectable()
export class SharesService {
  constructor(private readonly dataSource: DataSource) {}

  /** `GET /api/shares`: pending, source alive, newest first. */
  async list(recipientId: string): Promise<ShareListResponse> {
    const rows = await queryRows<ShareSummaryRow>(
      this.dataSource,
      `SELECT s.id, s.created_at, e.started_at, e.utc_offset_minutes, site.name AS site_name,
              d.first_name, d.last_name, d.avatar_url
         ${PENDING_SHARES}
        ORDER BY s.created_at DESC, s.id DESC`,
      [recipientId],
    );
    return {
      shares: rows.map((row) => ({
        id: row.id,
        sender: { firstName: row.first_name, lastName: row.last_name, avatarUrl: row.avatar_url },
        startedAt: row.started_at.toISOString(),
        utcOffsetMinutes: row.utc_offset_minutes,
        siteName: row.site_name,
        createdAt: row.created_at.toISOString(),
      })),
    };
  }

  /**
   * `GET /api/shares/:id`: what pre-fills the form (RG-52): the event, a snapshot of the site, and
   * the dive team reduced to the sender and the members connected to the recipient, under the
   * names of their profiles.
   *
   * @throws {NotFoundException} (`shareNotFound`) unless a pending proposal of the recipient, with
   *   its source alive.
   */
  prefill(recipientId: string, shareId: string): Promise<SharePrefill> {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const [row] = await queryRows<SharePrefillRow>(
        manager,
        `SELECT e.creator_id, d.first_name, d.last_name, d.avatar_url,
                e.started_at, e.utc_offset_minutes, e.entry_type, e.time_of_day, e.weather,
                e.air_temperature_c, e.sea_state, e.current_strength, e.dive_center,
                site.name AS site_name, site.locality AS site_locality, site.region AS site_region,
                site.area AS site_area, site.latitude AS site_latitude,
                site.longitude AS site_longitude, site.type AS site_type
           ${PENDING_SHARES} AND s.id = $2`,
        [recipientId, shareId],
      );
      if (row === undefined) {
        throw shareNotFound();
      }
      const team = await queryRows<TeamRow>(
        manager,
        `SELECT d.id AS diver_id, d.first_name, d.last_name
           FROM dive_participations p
           JOIN dive_buddies db ON db.owner_id = p.diver_id AND db.participation_id = p.id
           JOIN buddies b ON b.owner_id = db.owner_id AND b.id = db.buddy_id
           JOIN divers d ON d.id = b.linked_diver_id
          WHERE p.dive_event_id = (SELECT source_event_id FROM dive_shares WHERE id = $3)
            AND p.diver_id = $1 AND p.deleted_at IS NULL AND b.deleted_at IS NULL
            AND d.id <> $1 AND d.id <> $2
            AND EXISTS (
              SELECT 1 FROM diver_connections c
               WHERE c.status = 'accepted'
                 AND c.diver_a_id = LEAST($2::uuid, d.id) AND c.diver_b_id = GREATEST($2::uuid, d.id)
            )
            AND NOT EXISTS (
              SELECT 1 FROM diver_blocks k
               WHERE (k.blocker_id = $2 AND k.blocked_id = d.id)
                  OR (k.blocker_id = d.id AND k.blocked_id = $2)
            )
          GROUP BY d.id, d.first_name, d.last_name
          ORDER BY d.id`,
        [row.creator_id, recipientId, shareId],
      );
      const sender: ShareTeamMember = {
        diverId: row.creator_id,
        firstName: row.first_name,
        lastName: row.last_name,
      };
      return {
        sender: { firstName: row.first_name, lastName: row.last_name, avatarUrl: row.avatar_url },
        event: {
          startedAt: row.started_at.toISOString(),
          utcOffsetMinutes: row.utc_offset_minutes,
          entryType: row.entry_type,
          timeOfDay: row.time_of_day,
          weather: row.weather,
          airTemperatureC: fromNullableNumeric(row.air_temperature_c),
          seaState: row.sea_state,
          currentStrength: row.current_strength,
          diveCenter: row.dive_center,
        },
        site: {
          name: row.site_name,
          locality: row.site_locality,
          region: row.site_region,
          area: row.site_area,
          latitude: fromNullableNumeric(row.site_latitude),
          longitude: fromNullableNumeric(row.site_longitude),
          type: row.site_type,
        },
        team: [
          sender,
          ...team.map((member) => ({
            diverId: member.diver_id,
            firstName: member.first_name,
            lastName: member.last_name,
          })),
        ],
      };
    });
  }

  /**
   * `POST /api/shares/:id/decline` (RG-54): final. Declining again changes nothing.
   *
   * @throws {NotFoundException} (`shareNotFound`) for an unknown proposal or another diver's.
   * @throws {ShareUnavailableError} when it was accepted.
   */
  async decline(recipientId: string, shareId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const share = await lockShareIn(manager, shareId);
      if (share === null || !isSameUuid(share.recipientId, recipientId)) {
        throw shareNotFound();
      }
      if (share.status === 'accepted') {
        throw new ShareUnavailableError();
      }
      if (share.status === 'pending') {
        await manager.query(
          `UPDATE dive_shares SET status = 'declined', responded_at = now() WHERE id = $1`,
          [share.id],
        );
      }
    });
  }
}
