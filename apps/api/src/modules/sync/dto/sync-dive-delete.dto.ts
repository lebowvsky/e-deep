import { IsString, IsUUID } from 'class-validator';
import { IsSyncInstant, Required } from '../../../common/validation/field-rules';

/**
 * The fields of a `dive-delete` change of the sync push (D-43): the dive's event id and the base
 * of the deletion (D-41), required. Its shape (its keys) is checked with the envelope.
 */
export class SyncDiveDeleteDto {
  @Required()
  @IsUUID('all')
  id: string;

  @Required()
  @IsString()
  @IsSyncInstant()
  baseUpdatedAt: string;
}
