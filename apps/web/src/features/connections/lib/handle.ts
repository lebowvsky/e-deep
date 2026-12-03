import { isApiHttpError } from '@/shared/lib/apiClient';

/** 3 to 30 characters `[a-z0-9_]`, once trimmed and lowercased (the API's rule). */
const HANDLE_PATTERN = /^[a-z0-9_]{3,30}$/;

export const HANDLE_HINT = '3 à 30 caractères : lettres minuscules, chiffres et « _ ».';
export const DISCOVERABLE_HINT =
  'Désactivé : personne ne peut te trouver par ton pseudo. Ton QR fonctionne toujours.';
export const DISCOVERABLE_ON_HINT =
  'Activé : les plongeurs qui connaissent ton pseudo exact peuvent t’envoyer une demande.';

export type HandleError = 'pattern' | 'reserved' | 'taken' | 'requires-handle';

export const HANDLE_ERROR_MESSAGES: Record<HandleError, string> = {
  pattern: `Pseudo invalide. ${HANDLE_HINT}`,
  reserved: 'Ce pseudo est réservé.',
  taken: 'Ce pseudo est déjà pris.',
  'requires-handle': 'Enregistre d’abord un pseudo pour te rendre trouvable.',
};

/** What the diver typed, as the API stores it: no « @ », no spaces around, lowercase. */
export function normalizeHandle(typed: string): string {
  return typed.trim().replace(/^@/, '').toLowerCase();
}

export const isValidHandle = (handle: string) => HANDLE_PATTERN.test(handle);

/** The error of a `PUT /api/me/handle` or of a search the diver can fix; `null` otherwise. */
export function handleErrorOf(error: unknown): HandleError | null {
  if (isApiHttpError(error, 409, 'handle-taken')) return 'taken';
  if (!isApiHttpError(error, 400, 'validation-failed')) return null;
  const fields = error.fieldErrors ?? {};
  if (fields.handle?.includes('reserved')) return 'reserved';
  if (fields.handle?.includes('pattern')) return 'pattern';
  if (fields.discoverable?.includes('requires-handle')) return 'requires-handle';
  return null;
}
