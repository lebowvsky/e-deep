// The sites in words, shown and spoken (screens 43 and 44).
import {
  formatDiveCount,
  formatDiveWeekday,
  formatLongDate,
  formatMeasure,
  formatMonthYear,
  formatOneDecimal,
} from '@e-deep/client/format';
import type { GeoPoint } from '@e-deep/client/model';
import { SITE_TYPE_LABELS } from '@e-deep/client/sites';

import type { Fact, Measure } from '@/features/dives/detailText';
import { spokenDuration } from '@/features/dives/diveText';
import type { LogbookDive } from '@/features/dives/toLoggedDive';

import { countDives, type LocalSite, type SiteGroup } from './localSites';

export const NO_POSITION = 'Position à préciser';

const siteCount = (count: number) => `${count} ${count > 1 ? 'sites' : 'site'}`;

/** « 2 sites trouvés » */
export const foundSites = (count: number) =>
  count === 0 ? 'Aucun site trouvé' : `${siteCount(count)} trouvé${count > 1 ? 's' : ''}`;

/** « 21 sites · 127 plongées » */
export function sitesTotal(sites: readonly LocalSite[]) {
  const parts = [siteCount(sites.length), formatDiveCount(countDives(sites))];
  return { text: parts.join(' · '), spoken: parts.join(', ') };
}

export function groupHeader({ region, data, diveCount }: SiteGroup) {
  const title = region ?? 'Sans région';
  const parts = [siteCount(data.length), formatDiveCount(diveCount)];
  return { title, total: parts.join(' · '), spoken: [title, ...parts].join(', ') };
}

export const spokenPlace = (place: string) => place.replaceAll(' · ', ', ');

/** « Pointe de la Revellata, Calvi, Corse, 8 plongées », `place` being what the line shows. */
export function spokenSite({ name, position, diveCount }: LocalSite, place: string | null) {
  return [
    name,
    position === null ? NO_POSITION.toLowerCase() : place === null ? null : spokenPlace(place),
    diveCount === 0 ? 'aucune plongée' : formatDiveCount(diveCount),
  ]
    .filter((part) => part !== null)
    .join(', ');
}

/** « 6 sites ici. Zoomer pour les voir » */
export const spokenCluster = (count: number) => `${siteCount(count)} ici. Zoomer pour les voir`;

/** « Pointe de la Revellata, 8 plongées » */
export const spokenMarker = ({ name, diveCount }: LocalSite) =>
  `${name}, ${diveCount === 0 ? 'aucune plongée' : formatDiveCount(diveCount)}`;

/** « 8 plongées ici » */
export const divesHere = (count: number) =>
  `${count === 0 ? 'Aucune plongée' : formatDiveCount(count)} ici`;

/**
 * The two figures of the page and of the preview, which always dates the depth; none without a dive.
 */
export function siteMeasures(
  { dives }: LocalSite,
  recordDepthM: number | null,
  isDated = false,
): { count: Measure; depth: Measure; isRecord: boolean } | null {
  const oldest = dives.at(-1);
  // The latest of the deepest, on a tie.
  const [deepest] = [...dives].sort((a, b) => b.depthMaxM - a.depthMaxM);
  if (oldest === undefined || deepest === undefined) return null;
  const since = formatMonthYear(oldest.date.slice(0, 7));
  const depth = formatMeasure(deepest.depthMaxM);
  const isRecord = deepest.depthMaxM === recordDepthM;
  const isSaidRecord = isRecord && !isDated;
  const depthCaption = isSaidRecord ? 'Ton record personnel' : dayOf(deepest.date);
  return {
    count: {
      label: 'Plongées ici',
      value: String(dives.length),
      caption: `Depuis ${since}`,
      spoken: `Plongées ici, ${dives.length}, depuis ${since}`,
    },
    depth: {
      label: 'Ta prof. max ici',
      value: depth,
      unit: 'm',
      caption: depthCaption,
      spoken: `Ta profondeur max ici, ${depth} mètres, ${isSaidRecord ? 'ton record personnel' : depthCaption}`,
    },
    isRecord,
  };
}

/** « 9 avril 2026 », the day written in the date, whatever the time zone of the device. */
const dayOf = (date: string) => formatLongDate(`${date.slice(0, 10)}T12:00:00`);

const degrees = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

/** « 42,585° N · 8,723° E » */
export function positionText({ latitude, longitude }: GeoPoint) {
  const lat = degrees.format(Math.abs(latitude));
  const lon = degrees.format(Math.abs(longitude));
  return {
    text: `${lat}° ${latitude < 0 ? 'S' : 'N'} · ${lon}° ${longitude < 0 ? 'W' : 'E'}`,
    spoken: `${lat} degrés ${latitude < 0 ? 'sud' : 'nord'}, ${lon} degrés ${longitude < 0 ? 'ouest' : 'est'}`,
  };
}

/** A line of « Tes plongées ici ». */
export function siteDiveText({ number, date, depthMaxM, durationMin }: LogbookDive) {
  const year = date.slice(0, 4);
  const depth = formatOneDecimal(depthMaxM);
  return {
    day: `${formatDiveWeekday(date)} ${year}`,
    number: `n° ${number}`,
    depth: `${depth}\u00A0m`,
    duration: `${durationMin}\u00A0min`,
    spoken: `Plongée ${number}, ${dayOf(date)}, ${depth} mètres, ${spokenDuration(durationMin)}`,
  };
}

function depthRange({ depthMinM, depthMaxM }: LocalSite): string | null {
  const [min, max] = [depthMinM, depthMaxM].map((depth) =>
    depth === null ? null : formatMeasure(depth),
  );
  if (min != null && max != null) return `${min} à ${max}`;
  if (min != null) return `dès ${min}`;
  return max != null ? `jusqu’à ${max}` : null;
}

/** « Infos du site »: only what was entered, the app cannot complete it. */
export function siteInfoFacts(site: LocalSite): Fact[] {
  const range = depthRange(site);
  const facts: { label: string; value: string | null; spoken?: string }[] = [
    { label: 'Type', value: site.type === null ? null : SITE_TYPE_LABELS[site.type] },
    {
      label: 'Profondeur',
      value: range === null ? null : `${range} m`,
      spoken: `Profondeur, ${range} mètres`,
    },
    { label: 'Localité', value: site.locality },
    { label: 'Région', value: site.region },
  ];
  return facts.flatMap(({ label, value, spoken = `${label}, ${value}` }) =>
    value === null ? [] : [{ label, value, spoken }],
  );
}
