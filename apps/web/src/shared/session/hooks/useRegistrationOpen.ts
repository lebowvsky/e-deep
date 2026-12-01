import { useQuery } from '@tanstack/react-query';
import { registrationQueryOptions } from '../api/registrationApi';
import { useAuthServices } from './useAuthServices';

/**
 * Whether the sign-up is offered (D75), as the API says (`REGISTRATION_ENABLED`). The public entry
 * loads it before its first render; unknown (not loaded, API down) means closed.
 */
export function useRegistrationOpen(): boolean {
  const { authClient } = useAuthServices();
  const { data } = useQuery(registrationQueryOptions(authClient));
  return data?.open ?? false;
}
