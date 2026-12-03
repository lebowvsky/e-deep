// Texts of the connections (design/pages/binomes-notifications.md), neutral in gender, and the
// reading of the API's errors.
import { isApiHttpError } from '@/shared/lib/apiClient';

export const TOO_MANY_ATTEMPTS = 'Trop de tentatives. Réessaie dans quelques minutes.';
export const NO_RESULT = 'Aucun plongeur trouvable avec ce pseudo.';
export const TOO_MANY_PENDING =
  'Tu as déjà 20 demandes en attente. Annule-en avant d’en envoyer une autre.';
export const LOAD_FAILED = 'Tes binômes n’ont pas pu être chargés.';
export const ACTION_FAILED = 'L’action n’a pas abouti. Réessaie.';
export const COPY_FAILED = 'Copie impossible : sélectionne le lien pour le copier.';

/** The search and the invitations share one bucket of attempts (D77). */
export const isThrottled = (error: unknown) => isApiHttpError(error, 429, 'too-many-attempts');

/** One neutral `404` for every reason (unknown, rotated, mine, blocked: D77). */
export const isNotFound = (error: unknown) => isApiHttpError(error, 404);

export const isTooManyPending = (error: unknown) =>
  isApiHttpError(error, 409, 'too-many-pending-requests');
