import { createContext, use, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';

import { Toast } from '@/shared/ui/Toast';

interface DiveNotice {
  /** The number of the dive just deleted, `null` once it was said. */
  deletedNumber: number | null;
  setDeletedNumber: (number: number | null) => void;
}

const DiveNoticeContext = createContext<DiveNotice | null>(null);

/** What the detail of a dive leaves for the log to say, once the diver is back on it (screen 39). */
export function DiveNoticeProvider({ children }: { children: ReactNode }) {
  const [deletedNumber, setDeletedNumber] = useState<number | null>(null);
  const notice = useMemo(() => ({ deletedNumber, setDeletedNumber }), [deletedNumber]);
  return <DiveNoticeContext value={notice}>{children}</DiveNoticeContext>;
}

export function useDiveNotice(): DiveNotice {
  const notice = use(DiveNoticeContext);
  if (notice === null) throw new Error('useDiveNotice must be used under DiveNoticeProvider');
  return notice;
}

export const NOTICE_DURATION_MS = 5000;

/** Over the log: « Plongée n° 127 supprimée », gone by itself. */
export function DeletedDiveToast() {
  const { deletedNumber, setDeletedNumber } = useDiveNotice();
  useEffect(() => {
    if (deletedNumber === null) return;
    // Queued: the screen that comes back is read first.
    AccessibilityInfo.announceForAccessibilityWithOptions(`Plongée ${deletedNumber} supprimée`, {
      queue: true,
    });
    const timer = setTimeout(() => setDeletedNumber(null), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [deletedNumber, setDeletedNumber]);
  return deletedNumber === null ? null : (
    <Toast icon="delete" message={`Plongée n° ${deletedNumber} supprimée`} />
  );
}
