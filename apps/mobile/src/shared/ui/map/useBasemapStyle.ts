import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { BASEMAP_STYLE_URL, toBasemapStyle } from './mapStyle';

/** Without an answer by then, the map is said to be unavailable. */
const BASEMAP_TIMEOUT_MS = 10_000;

const RECHECK_AFTER_MS = 5 * 60_000;

const BASEMAP = ['basemap'];

async function loadBasemapStyle() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BASEMAP_TIMEOUT_MS);
  try {
    // Not from a cache: offline, the map must say so rather than draw a blank.
    const response = await fetch(BASEMAP_STYLE_URL, {
      headers: { 'Cache-Control': 'no-cache' },
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('No basemap style');
    const served: unknown = await response.json();
    return toBasemapStyle(served);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The basemap. Asking for its style is how the app knows that the map has no network (it detects none):
 * asked again, when the last answer is old or was a failure, each time the map is shown and the app comes
 * back to the front. Without an answer the map is unavailable, even one already drawn: it would be blank
 * wherever the diver has not been yet.
 */
export function useBasemapStyle() {
  const client = useQueryClient();
  const { data, dataUpdatedAt, isError } = useQuery({
    queryKey: BASEMAP,
    queryFn: loadBasemapStyle,
  });

  const isFocused = useIsFocused();
  useEffect(() => {
    if (!isFocused) return;
    const check = () => {
      // Not the `staleTime` of the query: its timer may be late in an app that was suspended.
      const last = client.getQueryState(BASEMAP);
      const isRecent = Date.now() - (last?.dataUpdatedAt ?? 0) < RECHECK_AFTER_MS;
      if (last?.status === 'success' && !last.isInvalidated && isRecent) return;
      void client.refetchQueries({ queryKey: BASEMAP }, { cancelRefetch: false });
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => subscription.remove();
  }, [client, isFocused]);

  /** The answer that the native map could not draw. */
  const [failedAnswer, setFailedAnswer] = useState<number | null>(null);
  const fail = useCallback(() => {
    setFailedAnswer(dataUpdatedAt);
    void client.invalidateQueries({ queryKey: BASEMAP, refetchType: 'none' });
  }, [client, dataUpdatedAt]);

  return { mapStyle: data, isUnavailable: isError || failedAnswer === dataUpdatedAt, fail };
}
