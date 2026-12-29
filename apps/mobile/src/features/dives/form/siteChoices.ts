import type { DiveFormSiteOption } from '@e-deep/client/dive-form';
import type { LoggedDive } from '@e-deep/client/dives';
import { placeLabel } from '@e-deep/client/format';
import type { SyncSiteRecord } from '@e-deep/shared';

export interface SiteChoices {
  /** « Mes sites », dived or not. */
  sites: DiveFormSiteOption[];
  /** « Calvi · Corse »: the place of the latest dive, which a new site most likely shares. */
  lastPlace: string | null;
}

/** What the site picker offers. `log`: latest first. */
export function siteChoicesOf(
  records: readonly SyncSiteRecord[],
  log: readonly LoggedDive[],
): SiteChoices {
  const counts = new Map<string, number>();
  for (const { site } of log) counts.set(site.id, (counts.get(site.id) ?? 0) + 1);
  return {
    sites: records.map(({ id, name, locality, region }) => ({
      id,
      name,
      place: placeLabel(locality, region),
      diveCount: counts.get(id) ?? 0,
    })),
    lastPlace: log[0]?.site.place ?? null,
  };
}
