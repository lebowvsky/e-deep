// The dive log and the dive detail → view model of the dive pages. The contract checks and the
// requests are in `@e-deep/client/contracts`.
import type {
  DiveBuddyRef,
  DiveDetail,
  DiveLogResponse,
  DiveSiteRef as DiveSiteContract,
  DiveSummary,
} from '@e-deep/shared';
import {
  oxygenPercent,
  toRegionKey,
  type DiveDetailMember,
  type DiveDetailView,
  type DiveSiteRef,
  type LoggedDive,
  type SafetyStop,
} from '@e-deep/client/dives';
import { formatInitials, placeLabel } from '@e-deep/client/format';
import { toGeoPoint, type DiveMember } from '@e-deep/client/model';
import { avatarColorOf } from '@/shared/lib/avatarColor';

// ── Contract → view model ─────────────────────────────────────────────────────────────────────

/**
 * Who the user is: the contract leaves them out of the dive teams. The last name is `null` when
 * not entered (optional at onboarding, D36).
 */
export interface DiveLogOwner extends Pick<DiveMember, 'id' | 'firstName'> {
  lastName: string | null;
}

/** The user: neutral avatar, no colour (`Palanquee`); empty last name when they have none. */
export function toSelfMember(owner: DiveLogOwner): DiveMember {
  return {
    id: owner.id,
    firstName: owner.firstName,
    lastName: owner.lastName ?? '',
    initials: formatInitials(owner.firstName, owner.lastName),
    isSelf: true,
  };
}

function toBuddyMember(buddy: DiveBuddyRef): DiveMember {
  return {
    id: buddy.id,
    firstName: buddy.firstName,
    lastName: buddy.lastName,
    initials: formatInitials(buddy.firstName, buddy.lastName),
    color: avatarColorOf(buddy.id),
    isSelf: false,
  };
}

/** « Calvi · Corse », or whichever of the locality and the region was entered. */
function toSiteRef(site: DiveSiteContract): DiveSiteRef {
  return {
    id: site.id,
    name: site.name,
    place: placeLabel(site.locality, site.region),
    region: site.region === null ? null : toRegionKey(site.region),
    regionName: site.region,
  };
}

/** The contract lists the buddies; the view model holds the whole team, the user first. */
export function toLoggedDive(summary: DiveSummary, self: DiveMember): LoggedDive {
  return {
    id: summary.id,
    number: summary.number,
    date: summary.date,
    utcOffsetMinutes: summary.utcOffsetMinutes,
    site: toSiteRef(summary.site),
    team: [self, ...summary.buddies.map(toBuddyMember)],
    depthMaxM: summary.depthMaxM,
    durationMin: summary.durationMin,
    temperatureC: summary.temperatureC,
    gasMix: summary.gasMix,
    notes: summary.notes,
  };
}

export function toDiveLog(response: DiveLogResponse, owner: DiveLogOwner): LoggedDive[] {
  const self = toSelfMember(owner);
  return response.dives.map((summary) => toLoggedDive(summary, self));
}

/** The contract pairs both values (D-16); a lone half is not shown rather than guessed. */
function toSafetyStop(durationMin: number | null, depthM: number | null): SafetyStop | null {
  return durationMin === null || depthM === null ? null : { durationMin, depthM };
}

/**
 * The detail adds the event and participation fields, the site coordinates and area, and a level
 * to each member: the user's at the time of the dive, each buddy's declared one.
 */
export function toDiveDetailView(detail: DiveDetail, self: DiveMember): DiveDetailView {
  const dive = toLoggedDive(detail, self);
  const team: DiveDetailMember[] = [
    { ...self, level: detail.diverLevel },
    ...detail.buddies.map((buddy) => ({ ...toBuddyMember(buddy), level: buddy.level })),
  ];
  return {
    ...dive,
    site: {
      ...dive.site,
      position: toGeoPoint(detail.site.latitude, detail.site.longitude),
      area: detail.site.area,
    },
    team,
    visibilityM: detail.visibilityM,
    hadDecompression: detail.hadDecompression,
    stopsOk: detail.stopsOk,
    surfaceTemperatureC: detail.surfaceTemperatureC,
    safetyStop: toSafetyStop(detail.safetyStopDurationMin, detail.safetyStopDepthM),
    isRepetitive: detail.isRepetitive,
    conditions: {
      entryType: detail.entryType,
      timeOfDay: detail.timeOfDay,
      weather: detail.weather,
      airTemperatureC: detail.airTemperatureC,
      seaState: detail.seaState,
      currentStrength: detail.currentStrength,
      diveCenter: detail.diveCenter,
    },
    equipment: {
      o2Percent: oxygenPercent(detail.gasMix, detail.o2Percent),
      tankVolumeL: detail.tankVolumeL,
      tankMaterial: detail.tankMaterial,
      startPressureBar: detail.startPressureBar,
      endPressureBar: detail.endPressureBar,
      suitType: detail.suitType,
      suitThicknessMm: detail.suitThicknessMm,
      weightKg: detail.weightKg,
    },
    observations: detail.observations,
    sharedBy: detail.sharedBy,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
  };
}
