import { useIsFocused } from 'expo-router';
import {
  createContext,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { AccessibilityInfo } from 'react-native';

import type { IconName } from '@/shared/ui/Icon';
import { Toast } from '@/shared/ui/Toast';
import { theme } from '@/theme/theme';

/** `deleted` is said over the log, `saved` over the detail of the dive. */
export type DiveNoticeKind = 'deleted' | 'saved';

export interface DiveNotice {
  kind: DiveNoticeKind;
  number: number;
}

interface DiveNoticeState {
  /** What was just done to a dive, `null` once it was said. */
  notice: DiveNotice | null;
  setNotice: (notice: DiveNotice | null) => void;
  /** The last notice said, and the toast that said it. */
  saidRef: RefObject<{ notice: DiveNotice; by: string } | null>;
}

export const NOTICE_DURATION_MS = 5000;

const DiveNoticeContext = createContext<DiveNoticeState | null>(null);

/** What a screen of a dive leaves for the next one to say (screens 38 and 39). */
export function DiveNoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<DiveNotice | null>(null);
  const saidRef = useRef<{ notice: DiveNotice; by: string } | null>(null);
  // Here, not in the toast: its screen may be left before the end.
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  const state = useMemo(() => ({ notice, setNotice, saidRef }), [notice]);
  return <DiveNoticeContext value={state}>{children}</DiveNoticeContext>;
}

export function useDiveNotice(): DiveNoticeState {
  const state = use(DiveNoticeContext);
  if (state === null) throw new Error('useDiveNotice must be used under DiveNoticeProvider');
  return state;
}

const NOTICES: Record<DiveNoticeKind, { icon: IconName; color?: string; done: string }> = {
  deleted: { icon: 'delete', done: 'supprimée' },
  saved: { icon: 'done', color: theme.color.success, done: 'enregistrée' },
};

interface DiveNoticeToastProps {
  /** The only one this screen says. */
  kind: DiveNoticeKind;
  /** Above the floating button of the screen. */
  isRaised?: boolean;
}

/** « Plongée n° 127 supprimée », gone by itself. */
export function DiveNoticeToast({ kind, isRaised = false }: DiveNoticeToastProps) {
  const { notice, setNotice, saidRef } = useDiveNotice();
  const { icon, color, done } = NOTICES[kind];
  // Several screens can say it at once: the log and the sites, a dive opened from another.
  const isFocused = useIsFocused();
  const number = isFocused && notice?.kind === kind ? notice.number : null;
  const id = useId();
  // Before it is drawn: a tab that comes to the front does not repeat what another one said.
  useLayoutEffect(() => {
    if (number === null || notice === null) return;
    if (saidRef.current?.notice !== notice) {
      saidRef.current = { notice, by: id };
      // Queued: the screen that comes is read first.
      AccessibilityInfo.announceForAccessibilityWithOptions(`Plongée ${number} ${done}`, {
        queue: true,
      });
    } else if (saidRef.current.by !== id) {
      setNotice(null);
    }
  }, [number, notice, done, id, saidRef, setNotice]);
  return number === null ? null : (
    <Toast
      icon={icon}
      iconColor={color}
      message={`Plongée n° ${number} ${done}`}
      isRaised={isRaised}
    />
  );
}
