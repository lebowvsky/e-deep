// Offline synchronisation, client side (D54, §2.4), pure: the pull (lot 3b), the outbox, the push
// and the full resync (lot 3c) over a `LocalStore` port (expo-sqlite adapter in the app) and a
// `SyncApi` port, and `syncCycle`, the cycle the app runs.
export { applyPage, type AppliedPageCounts, type ApplyPageOptions } from './applyPage';
export { INITIAL_SYNC_STATE, retainedStateAfter, type SyncState } from './cursor';
export {
  dismissLostChange,
  keepServerVersion,
  reapplyConflictDraft,
  type ConflictLevels,
  type ConflictOutcome,
  type SeenVersions,
} from './conflicts';
export type {
  ConflictDraft,
  ConflictReason,
  DiveServerCopy,
  LocalStore,
  LocalStoreTransaction,
  OutboxBlockReason,
  OutboxEntry,
  OutboxServerCopy,
  OutboxWrite,
  SiteMerge,
  StampedTable,
  SyncRecordByTable,
  SyncTable,
} from './localStore';
export {
  abandonDiveLocally,
  deleteDiveLocally,
  newSiteRow,
  saveDiveLocally,
  type LocalDiveContext,
} from './localWrites';
export {
  abandonLocalWrite,
  baseUpdatedAtOf,
  MAX_CHANGES_PER_PUSH,
  MAX_PUSH_BODY_BYTES,
  nextBatch,
  outboxIdOf,
  recordDiveDelete,
  recordDiveWrite,
  recordSiteWrite,
  sentKeyOf,
  utf8Length,
  withBaseUpdatedAt,
  type NextBatchOptions,
  type OutboxBatch,
} from './outbox';
export {
  addPulledPage,
  EMPTY_PULL_SUMMARY,
  pullAll,
  type PullAllOptions,
  type PullOutcome,
  type PullStopReason,
  type PullSummary,
} from './pull';
export {
  addPushSummaries,
  applyPushResults,
  EMPTY_PUSH_SUMMARY,
  pushOutbox,
  recordFieldErrors,
  type PushOutboxOptions,
  type PushSummary,
} from './push';
export {
  fullResync,
  rebaseOutbox,
  type FullResyncOptions,
  type RebaseResult,
  type ResyncOutcome,
  type ResyncSummary,
  type ServedIds,
} from './rebase';
export {
  applyServerRecord,
  captureServerCopy,
  restoreServerCopy,
  UNKNOWN_SERVER_COPY,
  withServedEvent,
  withServedParticipation,
} from './serverCopy';
export { dismissSiteMerge } from './siteMerges';
export { sameSyncId, syncIdKey } from './syncIds';
export { latestInstant, NEVER_SERVED } from './syncInstants';
export {
  syncCycle,
  type SyncCycleOptions,
  type SyncCycleOutcome,
  type SyncCycleStop,
  type SyncCycleSummary,
} from './sync';
export {
  createHttpSyncApi,
  SYNC_PROTOCOL_VERSION,
  type SyncApi,
  type SyncPullRequest,
} from './syncApi';
export {
  isLiveOr,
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
export { isSyncPushResponse, isSyncPushResult, isSyncRecord } from './syncPushContract';
