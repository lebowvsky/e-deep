import { FREQUENT_DIVERS, type DiveFormDiverOption } from '@e-deep/client/dive-form';
import { computeFacets } from '@e-deep/client/dives';
import { capitalize, foldText, formatFullName, matchesText } from '@e-deep/client/format';

import type { LogbookDive } from '../toLoggedDive';

export interface TeamChoices {
  /** The divers of the log, most frequent first. */
  divers: DiveFormDiverOption[];
  frequentDivers: DiveFormDiverOption[];
  /** Codes of the current levels, by id of the contact: only those known. */
  levels: ReadonlyMap<string, string>;
}

/** What the team section and its picker offer. */
export function teamChoicesOf(log: readonly LogbookDive[]): TeamChoices {
  const divers = computeFacets(log).members;
  const levels = new Map<string, string>();
  for (const { team } of log) {
    for (const { id, isSelf, level } of team) if (!isSelf && level) levels.set(id, level.code);
  }
  return { divers, frequentDivers: divers.slice(0, FREQUENT_DIVERS), levels };
}

/** The divers whose name holds every word of `query`. */
export function searchDivers(
  divers: readonly DiveFormDiverOption[],
  query: string,
): DiveFormDiverOption[] {
  const words = query.split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return [];
  return divers.filter(({ member }) => {
    const name = foldText(formatFullName(member.firstName, member.lastName));
    return words.every((word) => matchesText(name, word));
  });
}

/** « élise marchand » → « Élise », « Marchand »; a name of several words keeps its case (« de la Tour »). */
export function splitFullName(name: string): { firstName: string; lastName: string } {
  const [firstName = '', ...rest] = name.trim().split(/\s+/);
  const lastName = rest.join(' ');
  return {
    firstName: capitalize(firstName),
    lastName: rest.length > 1 ? lastName : capitalize(lastName),
  };
}
