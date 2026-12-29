// The markers of the map: a site alone, or a bubble for those too close to tell apart (screen 40).
// Computed here rather than by the native map, whose layers the screen readers cannot see.
import type { GeoPoint } from '@e-deep/client/model';

import { FIT_MAX_ZOOM, fromWorld, toWorld, worldSizeAt } from '@/shared/ui/map/camera';
import { theme } from '@/theme/theme';

import type { LocalSite } from '../localSites';

export type PlacedSite = LocalSite & { position: GeoPoint };

export type SiteMarker =
  | { kind: 'site'; key: string; position: GeoPoint; site: PlacedSite }
  | { kind: 'cluster'; key: string; position: GeoPoint; sites: PlacedSite[] };

/** Closer than a bubble, two markers cover each other. */
const RADIUS = theme.size.mapCluster + theme.space[2];

export const isPlaced = (site: LocalSite): site is PlacedSite => site.position !== null;

/** Whole zooms only, and none beyond the last one with bubbles: the markers change at these steps. */
export const clusterLevel = (zoom: number) => Math.min(Math.floor(zoom), FIT_MAX_ZOOM + 1);

function groupsAt(sites: readonly PlacedSite[], level: number): PlacedSite[][] {
  if (level > FIT_MAX_ZOOM) return sites.map((site) => [site]);
  const reach = RADIUS / worldSizeAt(level);
  let left = sites.map((site) => ({ site, ...toWorld(site.position) }));
  const groups: PlacedSite[][] = [];
  for (let first = left[0]; first !== undefined; first = left[0]) {
    const { x, y } = first;
    const isNear = (other: { x: number; y: number }) =>
      Math.hypot(other.x - x, other.y - y) < reach;
    groups.push(left.filter(isNear).map(({ site }) => site));
    left = left.filter((other) => !isNear(other));
  }
  return groups;
}

function centreOf(sites: readonly PlacedSite[]): GeoPoint {
  const world = sites.map(({ position }) => toWorld(position));
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return fromWorld({ x: mean(world.map(({ x }) => x)), y: mean(world.map(({ y }) => y)) });
}

/** From north to south, the order in which they are read. */
export function markersAt(sites: readonly PlacedSite[], level: number): SiteMarker[] {
  const northFirst = [...sites].sort((a, b) => b.position.latitude - a.position.latitude);
  return groupsAt(northFirst, level)
    .flatMap((group): SiteMarker[] => {
      const [site] = group;
      if (site === undefined) return [];
      if (group.length === 1)
        return [{ kind: 'site', key: site.id, position: site.position, site }];
      return [
        { kind: 'cluster', key: `group-${site.id}`, position: centreOf(group), sites: group },
      ];
    })
    .sort((a, b) => b.position.latitude - a.position.latitude);
}

/** The first zoom, after `level`, at which these sites are no longer all in one bubble. */
export function zoomToSplit(sites: readonly PlacedSite[], level: number): number {
  let zoom = level + 1;
  while (zoom <= FIT_MAX_ZOOM && groupsAt(sites, zoom).length === 1) zoom += 1;
  return zoom;
}
