// From the records of the local base to the view model of the log (@e-deep/client/dives), with the
// rules of the web's mapping of `GET /api/dives`.
import { toRegionKey, type LoggedDive } from '@e-deep/client/dives';
import { formatInitials, placeLabel } from '@e-deep/client/format';
import type { DiveMember } from '@e-deep/client/model';
import type { SyncBuddyRecord } from '@e-deep/shared';

import type { SessionMe } from '@/features/auth/api/sessionMe';
import type { LocalDive } from '@/shared/lib/localStore/logbook';

/** The diver in their own teams: the device only keeps their first name. */
export function toSelfMember({ id, firstName }: SessionMe['diver']): DiveMember {
  return { id, firstName, lastName: '', initials: formatInitials(firstName, null), isSelf: true };
}

function toBuddyMember({ id, firstName, lastName }: SyncBuddyRecord): DiveMember {
  return { id, firstName, lastName, initials: formatInitials(firstName, lastName), isSelf: false };
}

export function toLoggedDive(
  { number, event, participation, site, buddies }: LocalDive,
  self: DiveMember,
): LoggedDive {
  return {
    id: event.id,
    number,
    date: event.startedAt,
    utcOffsetMinutes: event.utcOffsetMinutes,
    site: {
      id: site.id,
      name: site.name,
      place: placeLabel(site.locality, site.region),
      region: site.region === null ? null : toRegionKey(site.region),
      regionName: site.region,
    },
    team: [self, ...buddies.map(toBuddyMember)],
    depthMaxM: participation.maxDepthM,
    durationMin: participation.durationMin,
    temperatureC: participation.waterTemperatureC,
    gasMix: participation.gasMix,
    notes: participation.notes,
  };
}
