/** Stored form of a pseudo (`ck_divers__handle`, D-48). */
const HANDLE_PATTERN = /^[a-z0-9_]{3,30}$/;

/**
 * Pseudos that would pass for the service or its staff (RG-49), compared after normalisation.
 * Kept in the service, not in the database.
 */
const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'edeep',
  'e_deep',
  'help',
  'moderator',
  'root',
  'security',
  'staff',
  'support',
  'system',
]);

/** Why a pseudo is refused, as a `fieldErrors` code. */
export type HandleProblem = 'pattern' | 'reserved';

/** `btrim` + lowercase, as stored: `  Marine_R ` → `marine_r`. */
export function normalizeHandle(raw: string): string {
  return raw.trim().toLowerCase();
}

/** `null` for a valid normalised pseudo, else the reason it is refused. */
export function handleProblem(normalized: string): HandleProblem | null {
  if (!HANDLE_PATTERN.test(normalized)) {
    return 'pattern';
  }
  return RESERVED_HANDLES.has(normalized) ? 'reserved' : null;
}
