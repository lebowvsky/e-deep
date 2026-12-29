// From the records of the local base to the view model of the log (@e-deep/client/dives), with the
// rules of the web's mapping of `GET /api/dives`.
import { oxygenPercent, toRegionKey, type DiveDetailView } from '@e-deep/client/dives';
import { formatInitials, placeLabel } from '@e-deep/client/format';
import { toGeoPoint, type DiveMember } from '@e-deep/client/model';
import { latestInstant } from '@e-deep/client/sync';

import type { SessionMe } from '@/features/auth/api/sessionMe';
import type { LocalBuddy, LocalDive, UnsentState } from '@/shared/lib/localStore/logbook';

/**
 * A dive of the log with all its detail: the device holds it whole. Without what the sync leaves out:
 * the connection that proposed it and when it was created. `updatedAt`: the version of the server it
 * comes from, the base of a change (D-41).
 */
export type LogbookDive = Omit<DiveDetailView, 'sharedBy' | 'createdAt'> &
  Pick<LocalDive, 'missingBuddyIds' | 'toFix' | 'isServed'> & {
    unsent: UnsentState | null;
    /** The device holds its site, which has a page. */
    isSiteKnown: boolean;
  };

/** The diver in their own teams: the device only keeps their first name. */
export function toSelfMember({ id, firstName }: SessionMe['diver']): DiveMember {
  return { id, firstName, lastName: '', initials: formatInitials(firstName, null), isSelf: true };
}

function toBuddyMember({ id, firstName, lastName, level }: LocalBuddy) {
  return {
    level,
    id,
    firstName,
    lastName,
    initials: formatInitials(firstName, lastName),
    isSelf: false,
  };
}

/** `site` is missing only between a conflict and the pull that follows it. */
function toLoggedSite(siteId: string, site: LocalDive['site']): LogbookDive['site'] {
  if (site === null) {
    return {
      id: siteId,
      name: 'Site à synchroniser',
      place: null,
      region: null,
      regionName: null,
      position: null,
      area: null,
    };
  }
  return {
    id: site.id,
    name: site.name,
    place: placeLabel(site.locality, site.region),
    region: site.region === null ? null : toRegionKey(site.region),
    regionName: site.region,
    position: toGeoPoint(site.latitude, site.longitude),
    area: site.area,
  };
}

export function toLoggedDive(
  { number, event, participation, site, buddies, diverLevel, ...local }: LocalDive,
  self: DiveMember,
): LogbookDive {
  const { safetyStopDurationMin: stopMin, safetyStopDepthM: stopM } = participation;
  return {
    id: event.id,
    number,
    date: event.startedAt,
    utcOffsetMinutes: event.utcOffsetMinutes,
    site: toLoggedSite(event.siteId, site),
    isSiteKnown: site !== null,
    team: [{ ...self, level: diverLevel }, ...buddies.map(toBuddyMember)],
    depthMaxM: participation.maxDepthM,
    durationMin: participation.durationMin,
    temperatureC: participation.waterTemperatureC,
    gasMix: participation.gasMix,
    notes: participation.notes,
    visibilityM: participation.visibilityM,
    hadDecompression: participation.hasDecompression,
    stopsOk: participation.stopsOk,
    surfaceTemperatureC: participation.surfaceWaterTemperatureC,
    // Both or none (D-16): a lone half is not shown rather than guessed.
    safetyStop: stopMin === null || stopM === null ? null : { durationMin: stopMin, depthM: stopM },
    isRepetitive: participation.isRepetitive,
    conditions: {
      entryType: event.entryType,
      timeOfDay: event.timeOfDay,
      weather: event.weather,
      airTemperatureC: event.airTemperatureC,
      seaState: event.seaState,
      currentStrength: event.currentStrength,
      diveCenter: event.diveCenter,
    },
    equipment: {
      o2Percent: oxygenPercent(participation.gasMix, participation.o2Percent),
      tankVolumeL: participation.tankVolumeL,
      tankMaterial: participation.tankMaterial,
      startPressureBar: participation.startPressureBar,
      endPressureBar: participation.endPressureBar,
      suitType: participation.suitType,
      suitThicknessMm: participation.suitThicknessMm,
      weightKg: participation.weightKg,
    },
    observations: participation.observations,
    updatedAt: latestInstant(event.updatedAt, participation.updatedAt),
    ...local,
  };
}
