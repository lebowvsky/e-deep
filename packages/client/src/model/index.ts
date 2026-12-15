// Domain model shared by the dive log, the sites and the dashboard: types and the values of the
// contract unions (lot 1c).
export {
  CURRENT_STRENGTHS,
  ENTRY_TYPE_LABELS,
  SEA_STATE_LABELS,
  SEA_STATES,
  seaStateLabel,
  TIMES_OF_DAY,
  WEATHERS,
} from './conditions';
export { othersInTeam, selfFirst, type DiveMember } from './dive';
export { ENTRY_TYPES } from './entryType';
export { GAS_MIXES } from './gasMix';
export { distanceKm, toGeoPoint, type GeoPoint } from './geo';
export {
  SITE_ORIGINS,
  SITE_TYPES,
  SITE_ZONES,
  type Site,
  type SiteDive,
  type SiteDraft,
  type SiteEntry,
  type SiteOrigin,
  type SiteStats,
  type SiteType,
  type SiteZone,
  type StoredPlace,
} from './site';
