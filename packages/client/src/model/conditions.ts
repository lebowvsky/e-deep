import type { CurrentStrength, EntryType, SeaState, TimeOfDay, Weather } from '@e-deep/shared';

// Conditions of a dive event read by the dive pages and the proposals (provisional wording, H-18 of
// the data model).

// Every value of each union of the contract (D-14, deployed front first): a value the front does
// not know breaks it. Read by the guards of the dives and of the proposals.
export const TIMES_OF_DAY = ['DAY', 'NIGHT'] as const satisfies readonly TimeOfDay[];
export const WEATHERS = [
  'SUNNY',
  'CLOUDY',
  'OVERCAST',
  'RAIN',
] as const satisfies readonly Weather[];
export const CURRENT_STRENGTHS = [
  'NONE',
  'WEAK',
  'MODERATE',
  'STRONG',
] as const satisfies readonly CurrentStrength[];

export const SEA_STATES = [
  'CALM',
  'SLIGHT',
  'MODERATE',
  'ROUGH',
] as const satisfies readonly SeaState[];

/** Header tag and « Type » of the conditions: « Bateau », « Bord ». */
export const ENTRY_TYPE_LABELS: Record<EntryType, string> = { BOAT: 'Bateau', SHORE: 'Bord' };

export const SEA_STATE_LABELS: Record<SeaState, string> = {
  CALM: 'Calme',
  SLIGHT: 'Peu agitée',
  MODERATE: 'Agitée',
  ROUGH: 'Forte',
};

/** The sea in a list of conditions: « Mer calme », « Mer peu agitée ». */
export function seaStateLabel(seaState: SeaState): string {
  return `Mer ${SEA_STATE_LABELS[seaState].toLowerCase()}`;
}
