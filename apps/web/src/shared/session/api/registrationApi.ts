import type { RegistrationStatusResponse } from '@e-deep/shared';
import { queryOptions } from '@tanstack/react-query';
import type { AuthClient } from '../authClient';
import { sessionKeys } from './meApi';

/** Guard of `GET /api/auth/registration`. */
export function isRegistrationStatusResponse(value: unknown): value is RegistrationStatusResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'open' in value &&
    typeof value.open === 'boolean'
  );
}

/**
 * Whether the sign-up is open (D75): read from the API, so that opening or closing it is a change
 * of `REGISTRATION_ENABLED` on the server, without a new build. Fresh for a minute: a visitor going
 * from `/` to `/signup` asks once.
 */
export const registrationQueryOptions = (authClient: AuthClient) =>
  queryOptions({
    queryKey: sessionKeys.registration(),
    queryFn: ({ signal }) => authClient.registrationStatus({ signal }),
    staleTime: 60_000,
    // Unknown means closed (`useRegistrationOpen`): no retry delaying the landing page.
    retry: false,
  });
