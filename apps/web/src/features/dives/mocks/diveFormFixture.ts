// The dive and the suggestions of the form through the web's own adapters, for its tests. The form
// values are those of the package.
import { toDiveDetailView } from '../api/divesApi';
import { mockFilledDiveDetail } from './diveDetailResponse';
import { SELF, mockSites } from '@e-deep/client/testing';
import type { DiveDetailView, LoggedDive } from '@e-deep/client/dives';
import { buildDiveFormSources, type DiveFormSources } from '@e-deep/client/dive-form';
import type { Site } from '@e-deep/client/model';
import { buildSiteCatalogue } from '@/shared/sites/lib/siteCatalogue';
import { toDiveLogResponse } from './diveLogResponse';

export { CONTEXT, validValues } from '@e-deep/client/testing';

/** #127 of the mocked log with every detail field of the mockup. */
export function filledDive(): DiveDetailView {
  return toDiveDetailView(mockFilledDiveDetail('d127'), SELF);
}

/**
 * The sources of the form for `log`, with `sites` as the user's sites: by default those of the
 * mocked log that `log` dived (s01 → s23, same ids).
 */
export function formSourcesOf(
  log: readonly LoggedDive[],
  sites: readonly Site[] = mockSites.filter(({ id }) => log.some((dive) => dive.site.id === id)),
): DiveFormSources {
  const { dives } = toDiveLogResponse(log);
  return buildDiveFormSources(log, buildSiteCatalogue({ sites, dives }));
}
