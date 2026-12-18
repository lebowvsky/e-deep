import type { SyncPullResponse, SyncPushRequest, SyncPushResponse } from '@e-deep/shared';
import type { SyncApi, SyncPullRequest } from '../../sync';

/**
 * One answer of a scripted call: a response, an error to reject with, or a function of the request
 * giving either (to act on the local base while the request is on its way).
 */
export type ScriptedStep<Request, Response extends object> =
  Response | Error | ((request: Request) => Response | Error);

export interface ScriptedSyncApi {
  api: SyncApi;
  pulls: SyncPullRequest[];
  pushes: SyncPushRequest[];
}

function answer<Request, Response extends object>(
  steps: ReadonlyArray<ScriptedStep<Request, Response>>,
  requests: Request[],
  request: Request,
  what: string,
): Promise<Response> {
  requests.push(request);
  const step = steps[requests.length - 1];
  if (step === undefined) return Promise.reject(new Error(`No more ${what} in the script.`));
  const outcome = typeof step === 'function' ? step(request) : step;
  return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome);
}

/**
 * A `SyncApi` answering its pulls and its pushes, each with the next step of their own script; the
 * requests it received are kept for the assertions.
 */
export function scriptedSyncApi({
  pulls = [],
  pushes = [],
}: {
  pulls?: ReadonlyArray<ScriptedStep<SyncPullRequest, SyncPullResponse>>;
  pushes?: ReadonlyArray<ScriptedStep<SyncPushRequest, SyncPushResponse>>;
}): ScriptedSyncApi {
  const pullRequests: SyncPullRequest[] = [];
  const pushRequests: SyncPushRequest[] = [];
  return {
    api: {
      pull: (request) => answer(pulls, pullRequests, request, 'pages'),
      push: (request) => answer(pushes, pushRequests, request, 'push answers'),
    },
    pulls: pullRequests,
    pushes: pushRequests,
  };
}
