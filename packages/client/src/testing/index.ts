// Test doubles and fixtures, for the tests and the `?state=` mocks only. Never in a production build:
// `check-public-bundle` refuses them in the web's (the admin has no such check).
export { answerWith, createFakeApiClient } from './fakeApiClient';
export { CONTEXT, filledDive, formSourcesOf, validValues } from './dive-form/diveFormFixture';
export { mockDives } from './dives/dives';
export { elise, lucas, makeDive, thao } from './dives/diveFixture';
export { generateDives, isoOffsetMinutes } from './dives/generateDives';
export { createRandom, type Random } from './dives/random';
export { BUDDIES, SELF, type BuddyKey } from './dives/roster';
export { SITES, type MockSite, type SiteKey } from './dives/sites';
export { MOCK_SITES, mockSites } from './sites/sites';
export {
  createMemoryLocalStore,
  type MemoryLocalSeed,
  type MemoryLocalState,
  type MemoryLocalStore,
} from './sync/memoryLocalStore';
export { scriptedSyncApi, type ScriptedStep, type ScriptedSyncApi } from './sync/scriptedSyncApi';
export {
  diveChange,
  diveDeleteChange,
  outboxEntry,
  siteChange,
  siteTombstone,
  syncBuddy,
  syncDiveBuddy,
  syncDiveWrite,
  syncEvent,
  syncLevel,
  syncPage,
  syncParticipation,
  syncPushAnswer,
  syncSite,
  T1,
  T2,
  T3,
  tombstone,
} from './sync/syncFixtures';
