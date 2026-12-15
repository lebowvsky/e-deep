// Dive writes over HTTP: the `SaveDive` port on `POST /dives` (creation) and `PUT /dives/:id`
// (full replacement), D-24. Once saved, the log and the detail are refetched from the API: the
// logbook numbers are the API's (D26), never computed here.
import type { DiveWriteRequest, DiveWriteResponse } from '@e-deep/shared';
import type { QueryClient } from '@tanstack/react-query';
import { ApiError, isApiHttpError, type ApiClient } from '@e-deep/client/http';
import { isDateString, isNumber, isRecord, isString } from '@e-deep/client/guards';
import {
  DOMAIN_CODE_ERRORS,
  toDiveFormFieldErrors,
  type DiveFormFieldErrors,
} from './fieldErrorMapping';
import { divesKeys } from '@e-deep/client/contracts';
import type { SaveDive, SaveDiveInput, SaveDiveResult } from './saveDive';

export interface HttpDiveRepositoryDeps {
  apiClient: ApiClient;
  queryClient: QueryClient;
}

export function isDiveWriteResponse(value: unknown): value is DiveWriteResponse {
  return (
    isRecord(value) &&
    isString(value.id) &&
    isNumber(value.number) &&
    Number.isInteger(value.number) &&
    isDateString(value.updatedAt)
  );
}

/** The input of the port is the contract plus `kind`; the dive team comes in display order. */
export function toDiveWriteRequest(input: SaveDiveInput): DiveWriteRequest {
  return {
    event: input.event,
    participation: input.participation,
    observations: input.observations,
    site: input.contacts.site,
    buddies: input.contacts.buddies,
    baseUpdatedAt: input.baseUpdatedAt,
    // A creation only (D80); absent otherwise, as an older front sends it (D73).
    ...(input.kind === 'create' && input.fromShareId !== null
      ? { fromShareId: input.fromShareId }
      : {}),
  };
}

export const SITE_NOT_FOUND =
  'Ce site n’est plus dans ton carnet. Choisis-le à nouveau ou crée-le.';
export const TEAM_NOT_FOUND =
  'Un plongeur de la palanquée n’est peut-être plus dans ton carnet. Retire-le puis ajoute-le à nouveau.';

/**
 * `422 invalid-reference` names no field: a site, a buddy or a level unknown to the diver's log
 * (removed from another device, D-24). A site created by name cannot be the one: the site of the
 * log is blamed first (the likeliest), the dive team as well when it has members, so that fixing
 * the messages always clears the cause.
 */
function invalidReferenceErrors({ contacts }: SaveDiveInput): DiveFormFieldErrors {
  return {
    ...(contacts.site.isNew ? {} : { site: SITE_NOT_FOUND }),
    ...(contacts.buddies.length === 0 ? {} : { team: TEAM_NOT_FOUND }),
  };
}

/** What the diver can fix in the form, or `null` for a failure that is not theirs to fix. */
function fieldErrorsOf(error: unknown, input: SaveDiveInput): DiveFormFieldErrors | null {
  if (!(error instanceof ApiError) || error.kind !== 'http') return null;
  let errors: DiveFormFieldErrors | null = null;
  if (error.status === 400 && error.code === 'validation-failed' && error.fieldErrors) {
    errors = toDiveFormFieldErrors(error.fieldErrors);
  } else if (error.status === 400 && error.code !== undefined) {
    errors = DOMAIN_CODE_ERRORS[error.code] ?? null;
  } else if (error.status === 422 && error.code === 'invalid-reference') {
    errors = invalidReferenceErrors(input);
  } else if (error.status === 409 && error.code === 'buddy-link-conflict') {
    // A new contact linked to a diver one of the diver's contacts is already linked to (RG-45).
    errors = { team: TEAM_LINK_CONFLICT };
  }
  // Never an empty result: the form would show no message for a refused save.
  return errors !== null && Object.keys(errors).length > 0 ? errors : null;
}

const TEAM_LINK_CONFLICT =
  'Un plongeur de la palanquée est déjà associé à un de tes contacts : retire-le, puis ajoute ce contact.';

/** The proposal was accepted or declined meanwhile, or its dive deleted (D80). */
const isShareUnavailable = (error: unknown) => isApiHttpError(error, 409, 'share-unavailable');

const isIdentifierConflict = (error: unknown) =>
  error instanceof ApiError &&
  error.kind === 'http' &&
  error.status === 409 &&
  error.code === 'identifier-conflict';

/**
 * `SaveDive` over the API. Field errors and a proposal no longer available (`409
 * share-unavailable`) resolve `{ ok: false }`; anything else (404 of an edited
 * dive gone meanwhile, network, timeout) rejects with the `ApiError`.
 *
 * A creation answered `409 identifier-conflict` is replayed as a `PUT` on the same id. That id was
 * drawn by this form (D22) and kept by its draft: the API already holds a dive under it, stored by
 * a POST whose answer never came (timeout), and the diver changed the form before sending again —
 * same id, other content, so every new POST would be a 409. The PUT replaces that dive (last write
 * wins, D-25) when it is the diver's and not deleted; otherwise it answers 404, which rejects as
 * any other failure.
 */
export function createHttpDiveRepository({
  apiClient,
  queryClient,
}: HttpDiveRepositoryDeps): SaveDive {
  return async function saveDive(input: SaveDiveInput): Promise<SaveDiveResult> {
    const body = toDiveWriteRequest(input);
    const path = `dives/${encodeURIComponent(input.event.id)}`;
    // A replacement never accepts a proposal (D80).
    const replacement = toDiveWriteRequest({ ...input, fromShareId: null });
    const replace = () => apiClient.put(path, replacement, isDiveWriteResponse);
    const create = () =>
      apiClient.post('dives', body, isDiveWriteResponse).catch((error: unknown) => {
        if (isIdentifierConflict(error)) return replace();
        throw error;
      });
    let saved: DiveWriteResponse;
    try {
      saved = input.kind === 'create' ? await create() : await replace();
    } catch (error) {
      if (isShareUnavailable(error)) return { ok: false, shareUnavailable: true };
      const fieldErrors = fieldErrorsOf(error, input);
      if (fieldErrors === null) throw error;
      return { ok: false, fieldErrors };
    }
    // Awaited so that the page the form leads to reads the saved dive; a failed refetch does not
    // reject (`invalidateQueries`), the dive is saved whatever happens to the cache.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: divesKeys.log() }),
      queryClient.invalidateQueries({ queryKey: divesKeys.detail(saved.id) }),
    ]);
    return { ok: true, id: saved.id, number: saved.number };
  };
}
