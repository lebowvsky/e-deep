// Values, dive and suggestions of the dive form, for the unit tests.
import {
  buildDiveFormSources,
  emptyDiveFormValues,
  type DiveFormSources,
  type DiveFormValues,
  type ValidationContext,
} from '../../dive-form';
import type { DiveDetailView, LoggedDive } from '../../dives';
import type { Site, SiteDive, SiteEntry } from '../../model';
import { computeSiteStats } from '../../sites';
import { mockDives } from '../dives/dives';
import { mockSites } from '../sites/sites';

/** « L'essentiel » filled with valid values, nothing else. */
export function validValues(overrides: Partial<DiveFormValues> = {}): DiveFormValues {
  return {
    ...emptyDiveFormValues(),
    site: { id: 's01', name: 'Pointe de la Revellata' },
    date: '2026-04-09',
    entryTime: '10:05',
    exitTime: '10:49',
    durationMin: '44',
    maxDepthM: '18',
    ...overrides,
  };
}

export const CONTEXT: ValidationContext = {
  today: '2026-04-10',
  diverLevel: 'N2',
};

const FILLED_DIVE_ID = 'd127';
/** Mockup levels (the user N2, Lucas N3, Thao N2); any other diver has no declared level. */
const MOCKUP_LEVELS: Readonly<Record<string, string>> = { Marine: 'N2', Lucas: 'N3', Thao: 'N2' };

/** #127 of the mocked log with every detail field of the mockup, ballast left empty. */
export function filledDive(): DiveDetailView {
  const dive = mockDives.find(({ id }) => id === FILLED_DIVE_ID);
  if (!dive) throw new Error(`No mocked dive ${FILLED_DIVE_ID}`);
  return {
    ...dive,
    site: {
      ...dive.site,
      position: { latitude: 42.58, longitude: 8.725 },
      area: 'Méditerranée',
    },
    team: dive.team.map((member) => {
      const code = MOCKUP_LEVELS[member.firstName];
      return {
        ...member,
        level:
          code === undefined ? null : { agency: 'FFESSM', code, label: `Niveau ${code.slice(1)}` },
      };
    }),
    visibilityM: 25,
    hadDecompression: false,
    stopsOk: true,
    surfaceTemperatureC: 16,
    safetyStop: { durationMin: 3, depthM: 5 },
    isRepetitive: false,
    conditions: {
      entryType: 'BOAT',
      timeOfDay: 'DAY',
      weather: 'SUNNY',
      airTemperatureC: 19,
      seaState: 'CALM',
      currentStrength: 'WEAK',
      diveCenter: 'Calvi Plongée',
    },
    equipment: {
      o2Percent: 21,
      tankVolumeL: 12,
      tankMaterial: 'STEEL',
      startPressureBar: 200,
      endPressureBar: 60,
      suitType: 'SEMI_DRY',
      suitThicknessMm: 7,
      weightKg: null,
    },
    observations: [
      { label: 'Mérou brun', count: 2 },
      { label: 'Barracudas', count: null },
      { label: 'Gorgones rouges', count: null },
      { label: 'Corb', count: null },
      { label: 'Murène', count: null },
    ],
    sharedBy: null,
    createdAt: '2026-04-08T18:00:00.000Z',
    updatedAt: '2026-04-09T07:30:00.000Z',
  };
}

function toSiteDive(dive: LoggedDive): SiteDive {
  return {
    id: dive.id,
    number: dive.number,
    date: dive.date,
    depthMaxM: dive.depthMaxM,
    durationMin: dive.durationMin,
    temperatureC: dive.temperatureC,
    entryType: null,
    diveCenter: null,
    buddies: dive.team.filter((member) => !member.isSelf),
  };
}

/**
 * The sources of the form for `log`, with `sites` as the user's sites, most dived first as each app
 * gives them: by default those of the mocked log that `log` dived (s01 → s23, same ids).
 */
export function formSourcesOf(
  log: readonly LoggedDive[],
  sites: readonly Site[] = mockSites.filter(({ id }) => log.some((dive) => dive.site.id === id)),
): DiveFormSources {
  const entries: SiteEntry[] = sites
    .map((site) => {
      const dives = log.filter((dive) => dive.site.id === site.id).map(toSiteDive);
      return { site, dives, stats: computeSiteStats(dives) };
    })
    .sort((a, b) => b.stats.diveCount - a.stats.diveCount);
  return buildDiveFormSources(log, entries);
}
