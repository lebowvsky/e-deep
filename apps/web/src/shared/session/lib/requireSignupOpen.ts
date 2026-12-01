import type { RegistrationStatusResponse } from '@e-deep/shared';
import { redirect, type LoaderFunctionArgs } from 'react-router';
import { sessionKeys } from '../api/meApi';
import type { SessionLoaderDependencies } from './loadSession';
import { LOGIN_PATH } from './sessionPaths';

/**
 * Loader of `/signup`, for a change of page inside the public entry (whose loader does not run
 * again): to the login page, with the same query, when the cached status says the sign-up is closed
 * (D39, D75). It never asks the API: on a first load, the entry's loader runs along with it and
 * decides (`publicEntryLoader`). The API stays the authority (`403 registration-closed`).
 */
export function requireSignupOpen({ queryClient }: Pick<SessionLoaderDependencies, 'queryClient'>) {
  return ({ request }: Pick<LoaderFunctionArgs, 'request'>): Response | null => {
    const status = queryClient.getQueryData<RegistrationStatusResponse>(sessionKeys.registration());
    return status?.open === false ? redirect(`${LOGIN_PATH}${new URL(request.url).search}`) : null;
  };
}
