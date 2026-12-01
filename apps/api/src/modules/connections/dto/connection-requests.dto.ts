import type {
  BlockRequest,
  BuddyLinkRequest,
  ConnectionRequest,
  HandleUpdateRequest,
  LinkedContactRequest,
} from '@e-deep/shared';
import { IsBoolean, IsUUID } from 'class-validator';
import { IsText, Nullable, Required } from '../../../common/validation/field-rules';

/** Longest pseudo typed (spaces included): the service then checks the stored form (3 to 30). */
const HANDLE_INPUT_MAX_LENGTH = 60;

/** `ck_buddies__first_name` / `ck_buddies__last_name`. */
const CONTACT_NAME_MAX_LENGTH = 100;

/** Body of `PUT /api/me/handle` (D-48). Normalised and checked against the pattern by the service. */
export class HandleUpdateRequestDto implements HandleUpdateRequest {
  @Nullable()
  @IsText(1, HANDLE_INPUT_MAX_LENGTH)
  handle: string | null;

  @Required()
  @IsBoolean()
  discoverable: boolean;
}

/** Query of `GET /api/divers/search`. */
export class DiverSearchQueryDto {
  @Required()
  @IsText(1, HANDLE_INPUT_MAX_LENGTH)
  handle: string;
}

/** Body of `POST /api/connections/requests` and `POST /api/blocks`. */
export class DiverReferenceDto implements ConnectionRequest, BlockRequest {
  @Required()
  @IsUUID('all')
  diverId: string;
}

/** Body of `PUT /api/buddies/:id/link`. */
export class BuddyLinkRequestDto implements BuddyLinkRequest {
  @Nullable()
  @IsUUID('all')
  diverId: string | null;
}

/** Body of `POST /api/connections/:diverId/contact` (names stored trimmed). */
export class LinkedContactRequestDto implements LinkedContactRequest {
  @Required()
  @IsText(1, CONTACT_NAME_MAX_LENGTH)
  firstName: string;

  @Required()
  @IsText(1, CONTACT_NAME_MAX_LENGTH)
  lastName: string;
}
