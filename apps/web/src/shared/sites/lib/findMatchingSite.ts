import { isSameText } from '@/shared/lib/textMatch';
import { distanceKm, type GeoPoint } from '@/shared/model/geo';

/** Beyond this distance, two sites of the same name are two places (two « Sec » of two coasts). */
export const SAME_SITE_MAX_KM = 0.2;

/** What the rule reads of a site: its name and its position (`null` when not entered). */
export interface MatchableSite {
  name: string;
  position: GeoPoint | null;
}

/**
 * The one rule of « the same site » (a proposal's site among the diver's): the same name, case and
 * accents ignored, and less than 200 m apart when both have a position. Read by the « Nouveau site
 * pour toi » tag of the proposals and by the pre-filled form. `null`: none of `sites` matches.
 */
export function findMatchingSite<T extends MatchableSite>(
  target: MatchableSite,
  sites: readonly T[],
): T | null {
  return (
    sites.find(
      (site) =>
        isSameText(site.name, target.name) &&
        (site.position === null ||
          target.position === null ||
          distanceKm(site.position, target.position) < SAME_SITE_MAX_KM),
    ) ?? null
  );
}
