import type {
  SyncBuddyRecord,
  SyncEventRecord,
  SyncLevel,
  SyncParticipationRecord,
  SyncSiteRecord,
  SyncSiteTombstone,
  SyncTombstone,
} from '@e-deep/shared';
import type { SyncInstant } from '../../common/sync/sync-instant';
import type { PulledItem } from '../../common/sync/sync.types';
import type { Buddy } from '../buddies/buddy.entity';
import type { CertificationLevel } from '../certification-levels/certification-level.entity';
import { toCertificationLevelOption } from '../certification-levels/certification-level-contract.mapper';
import type { DiveSite } from '../dive-sites/dive-site.entity';
import { toLocalDateTime } from '../dives/dive-contract.mapper';
import type { DiveEvent } from '../dives/dive-event.entity';
import type { ParticipationWithBuddies } from '../dives/dive.types';

// Rows of the sync pull as the client receives them. A tombstone carries its id and instants only
// (plus the merge target of a site): never a copy of its data, health data above all (D-40).
// The instants are the SQL ones of `pullPage`, at the microsecond, never an entity's `Date`.

/** The instants of a live row. */
interface LiveInstants {
  readonly updatedAt: SyncInstant;
  readonly deletedAt: null;
}

/**
 * Splits a pulled item into a tombstone or a live row: `live` builds the record from the value,
 * the instants are added here.
 */
function liveOrTombstone<T, R>(
  { value, updatedAt, deletedAt }: PulledItem<T>,
  id: string,
  live: (value: T, instants: LiveInstants) => R,
): R | SyncTombstone {
  return deletedAt === null
    ? live(value, { updatedAt, deletedAt: null })
    : { id, updatedAt, deletedAt };
}

export function toSyncSite(item: PulledItem<DiveSite>): SyncSiteRecord | SyncSiteTombstone {
  const site = item.value;
  if (item.deletedAt !== null) {
    return {
      id: site.id,
      updatedAt: item.updatedAt,
      deletedAt: item.deletedAt,
      mergedIntoId: site.mergedIntoId,
    };
  }
  return {
    id: site.id,
    name: site.name,
    locality: site.locality,
    region: site.region,
    area: site.area,
    latitude: site.latitude,
    longitude: site.longitude,
    type: site.type,
    depthMinM: site.depthMinM,
    depthMaxM: site.depthMaxM,
    accessNotes: site.accessNotes,
    createdVia: site.createdVia,
    updatedAt: item.updatedAt,
    deletedAt: null,
  };
}

/** Neither the linked account nor anything of the connections (not pulled, skill offline-sync). */
export function toSyncBuddy(item: PulledItem<Buddy>): SyncBuddyRecord | SyncTombstone {
  return liveOrTombstone(item, item.value.id, (buddy, instants) => ({
    id: buddy.id,
    firstName: buddy.firstName,
    lastName: buddy.lastName,
    certificationLevelId: buddy.certificationLevelId,
    ...instants,
  }));
}

/** `startedAt` in the write contract's format: local wall clock with the dive's own offset. */
export function toSyncEvent(item: PulledItem<DiveEvent>): SyncEventRecord | SyncTombstone {
  return liveOrTombstone(item, item.value.id, (event, instants) => ({
    id: event.id,
    siteId: event.siteId,
    startedAt: toLocalDateTime(event.startedAt, event.utcOffsetMinutes),
    utcOffsetMinutes: event.utcOffsetMinutes,
    entryType: event.entryType,
    timeOfDay: event.timeOfDay,
    weather: event.weather,
    airTemperatureC: event.airTemperatureC,
    seaState: event.seaState,
    currentStrength: event.currentStrength,
    diveCenter: event.diveCenter,
    ...instants,
  }));
}

export function toSyncParticipation(
  item: PulledItem<ParticipationWithBuddies>,
): SyncParticipationRecord | SyncTombstone {
  return liveOrTombstone(
    item,
    item.value.participation.id,
    ({ participation, buddyIds, observations }, instants) => ({
      id: participation.id,
      eventId: participation.diveEventId,
      certificationLevelId: participation.certificationLevelId,
      maxDepthM: participation.maxDepthM,
      durationMin: participation.durationMin,
      waterTemperatureC: participation.waterTemperatureC,
      visibilityM: participation.visibilityM,
      gasMix: participation.gasMix,
      hasDecompression: participation.hasDecompression,
      stopsOk: participation.stopsOk,
      notes: participation.notes,
      surfaceWaterTemperatureC: participation.surfaceWaterTemperatureC,
      safetyStopDurationMin: participation.safetyStopDurationMin,
      safetyStopDepthM: participation.safetyStopDepthM,
      isRepetitive: participation.isRepetitive,
      o2Percent: participation.o2Percent,
      tankVolumeL: participation.tankVolumeL,
      tankMaterial: participation.tankMaterial,
      startPressureBar: participation.startPressureBar,
      endPressureBar: participation.endPressureBar,
      suitType: participation.suitType,
      suitThicknessMm: participation.suitThicknessMm,
      weightKg: participation.weightKg,
      buddyIds: [...buddyIds],
      // Already in the order the diver entered them (`loadObservations`, by position).
      observations: observations.map(({ label, count }) => ({ label, count })),
      ...instants,
    }),
  );
}

/** Inactive levels included: the client needs their order and whether they can be chosen. */
export function toSyncLevel(level: CertificationLevel): SyncLevel {
  return { ...toCertificationLevelOption(level), rank: level.rank, isActive: level.isActive };
}
