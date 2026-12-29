// The sites of the local base with the diver's dives there: list, groups by region, search.
import { placeLabel } from '@e-deep/client/format';
import { toGeoPoint, type GeoPoint } from '@e-deep/client/model';
import { regionGroupOf, searchSites } from '@e-deep/client/sites';
import type { SyncSiteRecord } from '@e-deep/shared';

import type { LogbookDive } from '@/features/dives/toLoggedDive';

export interface LocalSite extends Pick<
  SyncSiteRecord,
  'id' | 'name' | 'locality' | 'region' | 'type' | 'depthMinM' | 'depthMaxM' | 'accessNotes'
> {
  /** « Calvi · Corse » */
  place: string | null;
  /** `null`: « Position à préciser ». */
  position: GeoPoint | null;
  /** The diver's, latest first. */
  dives: LogbookDive[];
  diveCount: number;
}

/** `log`: latest first. */
export function localSitesOf(
  records: readonly SyncSiteRecord[],
  log: readonly LogbookDive[],
): LocalSite[] {
  const divesBySite = new Map<string, LogbookDive[]>();
  for (const dive of log) {
    const dives = divesBySite.get(dive.site.id);
    if (dives === undefined) divesBySite.set(dive.site.id, [dive]);
    else dives.push(dive);
  }
  return records.map((record) => {
    const { id, name, locality, region, type, depthMinM, depthMaxM, accessNotes } = record;
    const dives = divesBySite.get(id) ?? [];
    return {
      id,
      name,
      locality,
      region,
      type,
      depthMinM,
      depthMaxM,
      accessNotes,
      place: placeLabel(locality, region),
      position: toGeoPoint(record.latitude, record.longitude),
      dives,
      diveCount: dives.length,
    };
  });
}

export interface SiteGroup {
  /** `null`: neither region nor locality entered. */
  region: string | null;
  diveCount: number;
  /** The most dived first. */
  data: LocalSite[];
}

/** The regions by name, the sites without one last (screen 43). */
export function groupByRegion(sites: readonly LocalSite[]): SiteGroup[] {
  const groups = new Map<string | null, LocalSite[]>();
  // No query: the most dived first, then by name.
  for (const site of searchSites(sites, '')) {
    const region = regionGroupOf(site.place);
    const group = groups.get(region);
    if (group === undefined) groups.set(region, [site]);
    else group.push(site);
  }
  return [...groups]
    .map(([region, data]) => ({ region, data, diveCount: countDives(data) }))
    .sort((a, b) => {
      if (a.region === null || b.region === null) return a.region === null ? 1 : -1;
      return a.region.localeCompare(b.region, 'fr');
    });
}

export const countDives = (sites: readonly LocalSite[]) =>
  sites.reduce((total, { diveCount }) => total + diveCount, 0);

/** The sites whose name matches, best first, then those whose place does. */
export function findSites(sites: readonly LocalSite[], query: string): LocalSite[] {
  const byName = searchSites(sites, query);
  const found = new Set(byName.map(({ id }) => id));
  const byPlace = searchSites(
    sites.flatMap((site) =>
      site.place === null || found.has(site.id)
        ? []
        : [{ name: site.place, diveCount: site.diveCount, site }],
    ),
    query,
  );
  return [...byName, ...byPlace.map(({ site }) => site)];
}
