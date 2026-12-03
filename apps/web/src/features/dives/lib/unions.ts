// Every value of the unions of the dive contract: the guards of the API module, the draft guard
// and the choices of the form read them here (domain values, not HTTP).
import type { SuitType, TankMaterial } from '@e-deep/shared';

// Every value of each union: a value the front does not know breaks the contract (D-14, deployed
// front first). The gas mixes, the entry types and the conditions live in `@/shared/model/` (the
// dive log, the dashboard and the proposals read them).
export { ENTRY_TYPES } from '@/shared/model/entryType';
export { CURRENT_STRENGTHS, SEA_STATES, TIMES_OF_DAY, WEATHERS } from '@/shared/model/conditions';
export const TANK_MATERIALS = ['STEEL', 'ALUMINIUM'] as const satisfies readonly TankMaterial[];
export const SUIT_TYPES = ['WET', 'SEMI_DRY', 'DRY'] as const satisfies readonly SuitType[];
