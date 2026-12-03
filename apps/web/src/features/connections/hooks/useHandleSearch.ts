import type { DiverSearchResponse } from '@e-deep/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useApiClient } from '@/shared/hooks/useApiClient';
import { searchDivers } from '../api/connectionsApi';
import { connectionsKeys } from '../api/queryKeys';
import { isValidHandle, normalizeHandle } from '../lib/handle';
import {
  ACTION_FAILED,
  isNotFound,
  isTooManyPending,
  NO_RESULT,
  TOO_MANY_PENDING,
} from '../lib/messages';
import { searchOutcomeOf, type SearchOutcome } from '../lib/search';
import { useRequestConnection } from './useConnectionActions';

export interface HandleSearch {
  typed: string;
  setTyped: (value: string) => void;
  /** Searches the pseudo typed (« Rechercher », Entrée). */
  submit: () => void;
  outcome: SearchOutcome;
  /** The pseudo searched last (normalised), shown with the diver found. */
  submitted: string | null;
  /** « Envoyer une demande » to the diver found. */
  sendRequest: (diverId: string) => void;
  sending: boolean;
  /** Why the request was not sent (limit of 20, the diver gone). */
  requestError: string | null;
}

/**
 * « Ajouter par pseudo » (D77): an exact pseudo, searched when submitted; a pseudo that cannot
 * exist is refused here, without a call. Once a request is sent, the result says so.
 */
export function useHandleSearch(): HandleSearch {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState('');
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const request = useRequestConnection();
  const searchKey = connectionsKeys.search(submitted ?? '');
  const query = useQuery({
    queryKey: searchKey,
    queryFn: ({ signal }) => searchDivers(client, submitted ?? '', { signal }),
    enabled: submitted !== null,
    retry: false,
    // A new search asks again: someone may have become findable meanwhile.
    staleTime: 0,
  });

  const submit = () => {
    const handle = normalizeHandle(typed);
    request.reset();
    if (!isValidHandle(handle)) {
      setInvalid(true);
      setSubmitted(null);
      return;
    }
    setInvalid(false);
    if (handle === submitted) void query.refetch();
    else setSubmitted(handle);
  };

  const sendRequest = (diverId: string) =>
    request.mutate(diverId, {
      onSuccess: () =>
        queryClient.setQueryData<DiverSearchResponse>(searchKey, (data) =>
          data
            ? {
                results: data.results.map((result) =>
                  result.diver.id === diverId ? { ...result, connection: 'sent' } : result,
                ),
              }
            : data,
        ),
    });

  const outcome: SearchOutcome = invalid ? { kind: 'invalid' } : searchOutcomeOf(submitted, query);

  let requestError: string | null = null;
  if (request.error) {
    if (isTooManyPending(request.error)) requestError = TOO_MANY_PENDING;
    else if (isNotFound(request.error)) requestError = NO_RESULT;
    else requestError = ACTION_FAILED;
  }

  return {
    typed,
    setTyped,
    submit,
    outcome,
    submitted,
    sendRequest,
    sending: request.isPending,
    requestError,
  };
}
