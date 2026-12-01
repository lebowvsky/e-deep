import type { DiveWriteSite } from '@e-deep/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsObject, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import { IsText, Required } from '../../../common/validation/field-rules';
import { SitePlaceDto } from '../../dive-sites/dto/site-write-request.dto';

/** `ck_dive_sites__name`. */
const NAME_LENGTH = { min: 1, max: 120 } as const;

export class DiveWriteSiteDto implements DiveWriteSite {
  @Required()
  @IsUUID('all')
  id: string;

  /** Only used to create a new site (`isNew`). */
  @Required()
  @IsText(NAME_LENGTH.min, NAME_LENGTH.max)
  name: string;

  @Required()
  @IsBoolean()
  isNew: boolean;

  /**
   * Details of a new site taken from a proposal (D80), checked by the rules of the sites API.
   * Optional during the transition of D73; only with `isNew` (`requestConsistencyErrors`).
   */
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => SitePlaceDto)
  details?: SitePlaceDto | null;
}
