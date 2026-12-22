import type { SyncDiveWrite } from '@e-deep/shared';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsString, ValidateNested } from 'class-validator';
import { normalizeUuid } from '../../../common/ids/uuid';
import { UniqueBy } from '../../../common/validation/cross-field-rules';
import { IsSyncInstant, Nullable, Required } from '../../../common/validation/field-rules';
import { MAX_DIVE_BUDDIES } from '../../dives/dives.service';
import { DiveTeamMemberDto } from '../../dives/dto/dive-write-buddy.dto';
import { DiveWriteContentDto } from '../../dives/dto/dive-write-request.dto';

/**
 * `record` of a `dive` change of the sync push (D-39): the web body (`DiveWriteContentDto`, same
 * rules) without `fromShareId` and without `linkedDiverId` on the buddies (D85: no acceptance nor
 * link from the mobile app in V1), both refused like any unknown property (`_unknown`). The base
 * is a `SyncInstant` (D-41), unlike the web one.
 */
export class SyncDiveWriteDto extends DiveWriteContentDto implements SyncDiveWrite {
  /** 0 to 50 members, each once whatever the case of its id. */
  @Required()
  @IsArray()
  @ArrayMaxSize(MAX_DIVE_BUDDIES)
  @UniqueBy('id', normalizeUuid)
  @ValidateNested()
  @Type(() => DiveTeamMemberDto)
  buddies: DiveTeamMemberDto[];

  /** `max(event.updatedAt, participation.updatedAt)` as last pulled; `null` for a creation. */
  @Nullable()
  @IsString()
  @IsSyncInstant()
  baseUpdatedAt: string | null;
}
