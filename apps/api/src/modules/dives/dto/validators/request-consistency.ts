import type { ApiFieldErrors, DiveWriteRequest } from '@e-deep/shared';
import { isSameUuid } from '../../../../common/ids/uuid';

/**
 * Rules across the request (and with the route on a `PUT`), checked after the DTO, which cannot
 * see outside the object it validates. Identifiers are compared as UUIDs (case-insensitive).
 *
 * - `event.siteId` equals `site.id` (and `event.id` the route id on a `PUT`);
 * - `site.details` only describes a new site, `linkedDiverId` only a new contact: an existing
 *   one is linked through `PUT /api/buddies/:id/link` (RG-45);
 * - `fromShareId` only on a creation (D80).
 */
export function requestConsistencyErrors(
  request: DiveWriteRequest,
  routeId?: string,
): ApiFieldErrors {
  const fieldErrors: ApiFieldErrors = {};
  if (routeId !== undefined && !isSameUuid(request.event.id, routeId)) {
    fieldErrors['event.id'] = ['matches-route'];
  }
  if (!isSameUuid(request.event.siteId, request.site.id)) {
    fieldErrors['event.siteId'] = ['matches-site'];
  }
  if (!request.site.isNew && (request.site.details ?? null) !== null) {
    fieldErrors['site.details'] = ['new-only'];
  }
  request.buddies.forEach((buddy, index) => {
    if (!buddy.isNew && (buddy.linkedDiverId ?? null) !== null) {
      fieldErrors[`buddies.${index}.linkedDiverId`] = ['new-only'];
    }
  });
  if (routeId !== undefined && (request.fromShareId ?? null) !== null) {
    fieldErrors['fromShareId'] = ['create-only'];
  }
  return fieldErrors;
}
