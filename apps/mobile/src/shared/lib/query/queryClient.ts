// The query cache of the app: in memory only, never persisted (the local truth is the encrypted
// database, D56). It holds what the screens read of that database, so a purge clears it.
import { QueryClient } from '@tanstack/react-query';

/** First key of every query that reads the local base; read again after each sync cycle. */
export const LOCAL_DATA = 'local';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A local read needs no network, and the app detects none.
      networkMode: 'always',
      // The local base only changes through this app, which then invalidates `LOCAL_DATA`.
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
    },
  },
});
