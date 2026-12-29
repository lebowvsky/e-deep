// The two versions of a dive in conflict, in words (screen 62): only what differs.
import { observationLabel, observationSpoken } from '@e-deep/client/dives';
import {
  formatDaysAgo,
  formatFullName,
  formatMeasure,
  formatOneDecimal,
} from '@e-deep/client/format';
import { othersInTeam } from '@e-deep/client/model';
import { syncIdKey } from '@e-deep/client/sync';

import type { LocalConflict } from '@/shared/lib/localStore/logbook';

import {
  conditionsFacts,
  dateLine,
  equipmentFacts,
  MISSING,
  runFacts,
  spokenTime,
  type Fact,
} from './detailText';
import { spokenDuration } from './diveText';
import type { LogbookDive } from './toLoggedDive';

/** A field of one version. */
export interface VersionField extends Fact {
  /** Tells apart two values that read the same, e.g. two sites of one name. */
  id?: string;
  /** The value is a measure: its figure stands out from its unit. */
  measure?: { figure: string; unit: string };
}

const field = (label: string, value: string, spoken = value): VersionField => ({
  label,
  value,
  spoken: `${label}, ${spoken}`,
});

const missing = (label: string, words: string): VersionField => ({
  label,
  value: MISSING,
  spoken: `${label}, ${words}`,
  isMissing: true,
});

const measure = (label: string, figure: string, unit: string, spoken: string): VersionField => ({
  ...field(label, `${figure} ${unit}`, spoken),
  measure: { figure, unit },
});

const dateField = (dive: LogbookDive) => {
  const { text, spoken } = dateLine(dive);
  return field('Date', text, spoken);
};
const depthField = ({ depthMaxM }: LogbookDive) =>
  measure('Profondeur max', formatOneDecimal(depthMaxM), 'm', `${formatMeasure(depthMaxM)} mètres`);
const durationField = ({ durationMin }: LogbookDive) =>
  measure('Durée', String(durationMin), 'min', spokenDuration(durationMin));

function teamField({ team, missingBuddyIds }: LogbookDive): VersionField {
  const others = othersInTeam(team).map(({ firstName, lastName, level }) => {
    const name = formatFullName(firstName, lastName);
    return level === null || level === undefined ? name : `${name} (${level.code})`;
  });
  const count = missingBuddyIds.length;
  if (count > 0) others.push(`${count} ${count > 1 ? 'membres' : 'membre'} à synchroniser`);
  if (others.length === 0) return missing('Palanquée', 'aucun autre plongeur');
  const ids = [...othersInTeam(team).map(({ id }) => id), ...missingBuddyIds].map(syncIdKey);
  return { ...field('Palanquée', others.join(', ')), id: ids.sort().join() };
}

/** Every field the diver can enter, in the order of the detail. */
function fieldsOf(dive: LogbookDive): VersionField[] {
  const { site, visibilityM, notes, observations } = dive;
  return [
    {
      ...field(
        'Site',
        site.place === null ? site.name : `${site.name} · ${site.place}`,
        site.place === null ? site.name : `${site.name}, ${site.place.replaceAll(' · ', ', ')}`,
      ),
      id: syncIdKey(site.id),
    },
    dateField(dive),
    depthField(dive),
    durationField(dive),
    visibilityM === null
      ? missing('Visibilité', 'non renseignée')
      : measure(
          'Visibilité',
          formatMeasure(visibilityM),
          'm',
          `${formatMeasure(visibilityM)} mètres`,
        ),
    ...runFacts(dive),
    field('Paliers', dive.stopsOk ? 'Respectés' : 'À vérifier'),
    teamField(dive),
    ...equipmentFacts(dive),
    ...conditionsFacts(dive),
    (notes ?? '') === '' ? missing('Notes', 'rien de renseigné') : field('Notes', notes ?? ''),
    observations.length === 0
      ? missing('Observations', 'rien de renseigné')
      : field(
          'Observations',
          observations.map(observationLabel).join(', '),
          observations.map(observationSpoken).join(', '),
        ),
  ];
}

export interface VersionFields {
  server: VersionField[];
  mine: VersionField[];
}

/**
 * The fields that differ, the same ones on both sides, then the levels given with the version of
 * this device: the server's is not known, the diver sees at least that theirs changes a contact.
 */
export function differingFields(
  server: LogbookDive,
  mine: LogbookDive,
  givenLevels: LocalConflict['givenLevels'],
): VersionFields {
  const mineFields = fieldsOf(mine);
  const pairs = fieldsOf(server).flatMap((theirs, index) => {
    const own = mineFields[index];
    const isSame =
      own === undefined ||
      (own.value === theirs.value && own.note === theirs.note && own.id === theirs.id);
    return isSame ? [] : [{ theirs, own }];
  });
  const levels = givenLevels.map(({ firstName, lastName, levelCode }) =>
    field(`Niveau donné à ${formatFullName(firstName, lastName)}`, levelCode),
  );
  return {
    server: pairs.map(({ theirs }) => theirs),
    mine: [...pairs.map(({ own }) => own), ...levels],
  };
}

/** What tells the server's version when the other is a deletion. */
export const mainFields = (dive: LogbookDive): VersionField[] => [
  dateField(dive),
  depthField(dive),
  durationField(dive),
];

/** « Modifiée aujourd’hui à 9:12 », on the clock of the device. */
export function writtenText(done: 'Modifiée' | 'Supprimée', at: Date, now: Date) {
  const day = formatDaysAgo(at.toISOString(), now);
  const time = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
  return {
    text: `${done} ${day} à ${time}`,
    spoken: `${done.toLowerCase()} ${day} à ${spokenTime(time)}`,
  };
}
