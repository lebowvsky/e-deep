import type { SyncSiteWrite } from '@e-deep/shared';
import { IsString } from 'class-validator';
import { IsSyncInstant, Nullable } from '../../../common/validation/field-rules';
import { SiteCreateRequestDto } from '../../dive-sites/dto/site-write-request.dto';

/**
 * `record` of a `site` change of the sync push (D-39): the body of `POST /api/sites`, with the
 * same rules, and the client's base (D-41). No `deleted`: the push never deletes a site.
 */
export class SyncSiteWriteDto extends SiteCreateRequestDto implements SyncSiteWrite {
  /** `updatedAt` of the site as last pulled, at the microsecond; `null` for a creation. */
  @Nullable()
  @IsString()
  @IsSyncInstant()
  baseUpdatedAt: string | null;
}
