import type { RegistrationStatusResponse } from '@e-deep/shared';
import { registrationQueryOptions } from '../api/registrationApi';
import type { AuthClient } from '../authClient';
import type { SessionLoaderDependencies } from './loadSession';

/** `GET /api/auth/registration`, cancelled after `timeoutMs` (a timer of the page, cleared once it settles). */
function statusWithin(authClient: AuthClient, timeoutMs: number) {
  return async ({ signal }: { signal: AbortSignal }): Promise<RegistrationStatusResponse> => {
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    try {
      return await authClient.registrationStatus({
        signal: AbortSignal.any([signal, timeout.signal]),
      });
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * Whether the sign-up is open (D75), cached for the components (`useRegistrationOpen`). Fail-safe:
 * `false` when the API cannot tell in time (network, 5xx, `timeoutMs`); `POST /api/auth/register`
 * stays the authority anyway (`403 registration-closed`).
 */
export async function loadRegistrationOpen(
  { queryClient, authClient }: SessionLoaderDependencies,
  { timeoutMs }: { timeoutMs?: number } = {},
): Promise<boolean> {
  const query = registrationQueryOptions(authClient);
  try {
    const status = await queryClient.fetchQuery(
      timeoutMs === undefined ? query : { ...query, queryFn: statusWithin(authClient, timeoutMs) },
    );
    return status.open;
  } catch {
    return false;
  }
}
