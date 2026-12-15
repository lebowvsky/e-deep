import type { BuddyListResponse } from '@e-deep/shared';
import { Controller, Get } from '@nestjs/common';
import { CurrentDiverId } from '../../common/auth/current-diver-id.decorator';
import type { DiverId } from '../../common/auth/diver-id';
import { BuddiesService } from './buddies.service';

// The contacts of the current diver (D83). A web or mobile session (D52) with a complete profile and the current
// consent is required (global guards), and the answer is `no-store`. The diver always comes from
// `@CurrentDiverId()`; nothing is logged. `PUT /api/buddies/:id/link` lives with the connections
// (`BuddyLinksController`, RG-45).

@Controller('buddies')
export class BuddiesController {
  constructor(private readonly buddies: BuddiesService) {}

  /** `GET /api/buddies`: my live contacts, most dives together first, then by name. */
  @Get()
  list(@CurrentDiverId() diverId: DiverId): Promise<BuddyListResponse> {
    return this.buddies.list(diverId);
  }
}
