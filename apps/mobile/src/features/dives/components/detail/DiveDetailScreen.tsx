import type { DiveFormSection } from '@e-deep/client/dive-form';
import { describeDiveInLog } from '@e-deep/client/dives';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { headerMenu } from '@/shared/ui/headerMenu';
import { theme } from '@/theme/theme';

import { useAbandonChange } from '../../hooks/useAbandonChange';
import { useDeleteDive } from '../../hooks/useDeleteDive';
import { useLogbook } from '../../hooks/useLogbook';
import type { LogbookDive } from '../../toLoggedDive';
import { canEdit } from '../../unsentText';
import { DiveNotFound } from '../DiveNotFound';
import { LogGate } from '../LogGate';
import { ConflictSheet } from '../ConflictChoice';
import { DiveNoticeToast, useDiveNotice } from '../../DiveNotice';
import { Page, pageStyles } from '../Page';
import { UnreadableLog } from '../UnreadableLog';
import { DiveDetail } from './DiveDetail';

/** A dive of the log (screens 20 to 22), read from the local base: it opens without network. */
export function DiveDetailScreen({ id }: { id: string }) {
  return <LogGate>{(session) => <LoadedDive id={id} session={session} />}</LogGate>;
}

function LoadedDive({ id, session }: { id: string; session: SignedInSession }) {
  const { data, isError, refetch } = useLogbook(session);
  // The log as it was when the deletion began: the dive stays until its screen has left.
  const [leavingLog, setLeavingLog] = useState<LogbookDive[] | null>(null);
  const log = leavingLog ?? data;
  const askDelete = useDeleteDive(session, {
    onStart: () => setLeavingLog(data ?? null),
    onFailure: () => setLeavingLog(null),
  });
  const askAbandon = useAbandonChange(session);
  const router = useRouter();
  const { setNotice } = useDiveNotice();
  const [isChoosing, setIsChoosing] = useState(false);
  if (isError && leavingLog === null) {
    return (
      <Page>
        <UnreadableLog onRetry={() => void refetch()} />
      </Page>
    );
  }
  if (log === undefined) return <Page>{null}</Page>;
  const dive = log.find((entry) => entry.id === id);
  if (dive === undefined) return <DiveNotFound />;
  const onChosen = (isDeletion: boolean) => {
    setIsChoosing(false);
    if (!isDeletion) return;
    setLeavingLog(log);
    router.dismissTo('/dives');
    setNotice({ kind: 'deleted', number: dive.number });
  };
  return (
    <>
      <ReadyDive
        dive={dive}
        log={log}
        onDelete={() => askDelete(dive)}
        onAbandon={() => askAbandon(dive.id)}
        onChoose={() => setIsChoosing(true)}
      />
      {isChoosing ? (
        <ConflictSheet
          session={session}
          dive={dive}
          onClose={() => setIsChoosing(false)}
          onChosen={onChosen}
        />
      ) : null}
    </>
  );
}

interface ReadyDiveProps {
  dive: LogbookDive;
  log: LogbookDive[];
  onDelete: () => void;
  onAbandon: () => void;
  onChoose: () => void;
}

function ReadyDive({ dive, log, onDelete, onAbandon, onChoose }: ReadyDiveProps) {
  const router = useRouter();
  const insights = useMemo(() => describeDiveInLog(log, dive), [log, dive]);
  const { top } = useSafeAreaInsets();
  const [headBottom, setHeadBottom] = useState(Infinity);
  const [isHeadHidden, setIsHeadHidden] = useState(false);
  // iOS: the name of the site goes up into the bar once the page scrolls past it.
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIsHeadHidden(nativeEvent.contentOffset.y + top + theme.size.iconButton > headBottom);
  const edit = (section?: DiveFormSection) =>
    router.push({
      pathname: '/dives/[id]/edit',
      params: { id: dive.id, ...(section === undefined ? {} : { section }) },
    });
  const iosTitle = isHeadHidden ? dive.site.name : '';
  return (
    <>
      <Stack.Screen
        options={{
          title: Platform.OS === 'ios' ? iosTitle : `Plongée n° ${dive.number}`,
          ...headerMenu([
            ...(canEdit(dive)
              ? [{ label: 'Modifier', icon: 'edit', onPress: () => edit() } as const]
              : []),
            { label: 'Supprimer', icon: 'delete', destructive: true, onPress: onDelete },
          ]),
        }}
      />
      <ScrollView
        testID="dive-detail"
        style={pageStyles.screen}
        contentContainerStyle={pageStyles.content}
        contentInsetAdjustmentBehavior="automatic"
        onScroll={Platform.OS === 'ios' ? onScroll : undefined}
        scrollEventThrottle={SCROLL_THROTTLE_MS}
      >
        <DiveDetail
          dive={dive}
          insights={insights}
          onEdit={edit}
          onAbandon={onAbandon}
          onChoose={onChoose}
          onHeadLayout={({ nativeEvent: { layout } }) => setHeadBottom(layout.y + layout.height)}
          // In place of this one: « back » leads to the log from any dive.
          onOpen={(id) => router.replace({ pathname: '/dives/[id]', params: { id } })}
        />
      </ScrollView>
      <DiveNoticeToast kind="saved" />
    </>
  );
}

const SCROLL_THROTTLE_MS = 32;
