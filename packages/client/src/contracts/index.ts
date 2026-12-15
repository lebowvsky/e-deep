// The API contracts at the boundary (lot 1c): response guards, requests and query keys. No
// `queryOptions`: each app wraps the keys and requests in its own (D47).
export { fetchDashboard, isDashboardResponse } from './dashboardApi';
export { fetchDiveLog, isBuddyRef, isDiveLogResponse, isDiveSummary } from './diveLogApi';
export {
  fetchDive,
  isCertificationLevelRef,
  isDiveDetail,
  isDiveNotFound,
  isDiveObservation,
} from './divesApi';
export { dashboardKeys, divesKeys, sitesKeys } from './queryKeys';
export {
  isSiteListResponse,
  isSiteResponse,
  splitPlaceLabel,
  toSite,
  toSiteWriteRequest,
} from './siteContract';
