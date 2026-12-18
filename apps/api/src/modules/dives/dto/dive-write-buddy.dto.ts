import type { DiveWriteBuddy } from '@e-deep/shared';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { IsText, Nullable, Required } from '../../../common/validation/field-rules';

/** `ck_buddies__first_name` / `__last_name`, `ck_certification_levels__code`. */
const NAME_LENGTH = { min: 1, max: 100 } as const;
const LEVEL_CODE_LENGTH = { min: 1, max: 40 } as const;

/**
 * A member of the dive team, without a link to an account: the sync push writes no link (D85,
 * `SyncDiveBuddy`), the web form adds it (`DiveWriteBuddyDto`).
 */
export class DiveTeamMemberDto implements Omit<DiveWriteBuddy, 'linkedDiverId'> {
  @Required()
  @IsUUID('all')
  id: string;

  /** Only used to create a new buddy (`isNew`). */
  @Required()
  @IsText(NAME_LENGTH.min, NAME_LENGTH.max)
  firstName: string;

  @Required()
  @IsText(NAME_LENGTH.min, NAME_LENGTH.max)
  lastName: string;

  /** `null`: unchanged for an existing buddy, none for a new one (D-21). */
  @Nullable()
  @IsText(LEVEL_CODE_LENGTH.min, LEVEL_CODE_LENGTH.max)
  levelCode: string | null;

  @Required()
  @IsBoolean()
  isNew: boolean;
}

export class DiveWriteBuddyDto extends DiveTeamMemberDto implements DiveWriteBuddy {
  /**
   * A new contact linked to this diver (RG-45: an accepted connection, checked by the service).
   * Optional during the transition of D73; only with `isNew` (`requestConsistencyErrors`).
   */
  @IsOptional()
  @IsUUID('all')
  linkedDiverId?: string | null;
}
