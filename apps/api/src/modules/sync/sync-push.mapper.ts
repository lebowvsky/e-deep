import type { ApiFieldErrors, SyncRecord } from '@e-deep/shared';
import type { PulledItem } from '../../common/sync/sync.types';
import type { DiveSite } from '../dive-sites/dive-site.entity';
import type { SyncedDive } from '../dives/dive.types';
import { toSyncEvent, toSyncParticipation, toSyncSite } from './sync-pull.mapper';

// The server state of a rejected push record (`current`), in the shapes of the pull: tombstones
// stay minimal, instants are the SQL ones (read by the services at the microsecond).

export function toSyncSiteRecord(item: PulledItem<DiveSite>): SyncRecord {
  return { kind: 'site', row: toSyncSite(item) };
}

export function toSyncDiveRecord({ event, participation }: SyncedDive): SyncRecord {
  return {
    kind: 'dive',
    event: toSyncEvent(event),
    participation: toSyncParticipation(participation),
  };
}

/**
 * `fieldErrors` of a record keyed by their path in the body of the push
 * (`changes.1.record.participation.maxDepthM`), `_unknown` included: the prefix is the server's
 * own path, never a key sent by the client.
 */
export function prefixFieldErrors(fieldErrors: ApiFieldErrors, prefix: string): ApiFieldErrors {
  return Object.fromEntries(
    Object.entries(fieldErrors).map(([path, codes]) => [`${prefix}${path}`, codes]),
  );
}
