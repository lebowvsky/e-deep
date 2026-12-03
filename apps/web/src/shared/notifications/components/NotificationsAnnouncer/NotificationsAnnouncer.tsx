import { useState } from 'react';
import { LiveRegion } from '@/shared/ui/LiveRegion';
import { useNotificationsCount } from '../../hooks/useNotificationsCount';
import { bellAnnouncement } from '../../lib/bellLabel';

/**
 * Says the bell's count when it changes, never on a render alone nor at its first reading. Mount it
 * once (`AppShell`): a persistent polite region, read by screen readers when its text changes.
 */
export function NotificationsAnnouncer() {
  const total = useNotificationsCount()?.total ?? null;
  // The last count read, and what it changed into: derived from the count during the render (no
  // effect), the first known value is taken silently.
  const [seen, setSeen] = useState(total);
  const [message, setMessage] = useState('');
  if (total !== null && !Object.is(total, seen)) {
    setSeen(total);
    if (seen !== null) setMessage(bellAnnouncement(total));
  }
  return <LiveRegion visuallyHidden>{message}</LiveRegion>;
}
