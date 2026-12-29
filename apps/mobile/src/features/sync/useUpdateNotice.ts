import { useState } from 'react';

import type { SyncIssue } from './syncController';

/**
 * Whether to show that the app is too old to sync (screen 64): once, until closed, however many
 * cycles find it again. The line of the sync goes on saying it.
 */
export function useUpdateNotice(issue: SyncIssue | null) {
  const [state, setState] = useState<'none' | 'shown' | 'closed'>('none');
  // Kept through the next cycle, which clears the issue while it runs.
  if (state === 'none' && issue === 'client-outdated') setState('shown');
  return { isShown: state === 'shown', close: () => setState('closed') };
}
