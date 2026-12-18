// Offline synchronisation, client side (D54, §2.4), pure: the pull of lot 3b over a `LocalStore`
// port (expo-sqlite adapter in the app) and a `SyncApi` port. The push, the outbox and the full
// resync come at lot 3c.
export { applyPage, type AppliedPageCounts } from './applyPage';
export { INITIAL_SYNC_STATE, retainedStateAfter, type SyncState } from './cursor';
export type { LocalStore, LocalStoreTransaction, SyncRecordByTable, SyncTable } from './localStore';
export {
  pullAll,
  type PullAllOptions,
  type PullOutcome,
  type PullStopReason,
  type PullSummary,
} from './pull';
export {
  createHttpSyncApi,
  SYNC_PROTOCOL_VERSION,
  type SyncApi,
  type SyncPullRequest,
} from './syncApi';
export {
  isSyncBuddyRecord,
  isSyncEventRecord,
  isSyncInstant,
  isSyncLevel,
  isSyncParticipationRecord,
  isSyncPullResponse,
  isSyncSiteRecord,
  isSyncSiteTombstone,
  isSyncTombstone,
} from './syncPullContract';
