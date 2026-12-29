// Dive sites, client side (lot 1c): matching, search, zones, statistics, and the commands over the
// `SitesRepository` port (the HTTP adapter stays in each app).
export { findMatchingSite, SAME_SITE_MAX_KM, type MatchableSite } from './findMatchingSite';
export { SITE_TYPE_LABELS } from './labels';
export { regionGroupOf } from './regionGroup';
export { searchSites, searchWords, type SearchableSite } from './searchSites';
export {
  createSite,
  deleteSite,
  mergeSites,
  updateSite,
  type CreateSiteOptions,
  type DeleteSiteResult,
} from './siteCommands';
export { byLatest, computeSiteStats } from './siteStats';
export { type NewSite, type RemoveSiteOutcome, type SitesRepository } from './sitesRepository';
export { REGION_SUGGESTION_RADIUS_KM, suggestRegion } from './suggestRegion';
export { deriveZone } from './zone';
