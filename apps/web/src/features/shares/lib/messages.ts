// Texts of the proposals (design/pages/binomes-notifications.md · /notifications), neutral in
// gender, and the reading of the API's errors.
import { isApiHttpError } from '@/shared/lib/apiClient';

export const LOAD_FAILED = 'Tes notifications n’ont pas pu être chargées.';
export const ACTION_FAILED = 'L’action n’a pas abouti. Réessaie.';
export const SHARE_IGNORED = 'Proposition ignorée';
export const SHARE_UNAVAILABLE = 'Cette proposition n’est plus disponible.';

/** The proposal was accepted meanwhile (another tab, another device): `409 share-unavailable`. */
export const isShareUnavailable = (error: unknown) =>
  isApiHttpError(error, 409, 'share-unavailable');

/** One neutral `404` for a proposal unknown, answered or whose dive is gone. */
export const isShareNotFound = (error: unknown) => isApiHttpError(error, 404);

/** « 1 demande de connexion » + « t’attend » · « 3 demandes de connexion » + « t’attendent ». */
export function connectionRequestsText(count: number): { subject: string; verb: string } {
  return count > 1
    ? { subject: `${count} demandes de connexion`, verb: 't’attendent' }
    : { subject: `${count} demande de connexion`, verb: 't’attend' };
}
