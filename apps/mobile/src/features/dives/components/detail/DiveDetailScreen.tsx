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
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { headerMenu } from '@/shared/ui/headerMenu';
import { theme } from '@/theme/theme';

import { useDeleteDive } from '../../hooks/useDeleteDive';
import { useLogbook } from '../../hooks/useLogbook';
import type { LogbookDive } from '../../toLoggedDive';
import { LogGate } from '../LogGate';
import { DiveNoticeToast } from '../../DiveNotice';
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
  if (isError && leavingLog === null) {
    return (
      <Page>
        <UnreadableLog onRetry={() => void refetch()} />
      </Page>
    );
  }
  if (log === undefined) return <Page>{null}</Page>;
  const dive = log.find((entry) => entry.id === id);
  return dive === undefined ? (
    <DiveNotFound />
  ) : (
    <ReadyDive dive={dive} log={log} onDelete={() => askDelete(dive)} />
  );
}

interface ReadyDiveProps {
  dive: LogbookDive;
  log: LogbookDive[];
  onDelete: () => void;
}

function ReadyDive({ dive, log, onDelete }: ReadyDiveProps) {
  const router = useRouter();
  const insights = useMemo(() => describeDiveInLog(log, dive), [log, dive]);
  const { top } = useSafeAreaInsets();
  const [headBottom, setHeadBottom] = useState(Infinity);
  const [isHeadHidden, setIsHeadHidden] = useState(false);
  // iOS: the name of the site goes up into the bar once the page scrolls past it.
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIsHeadHidden(nativeEvent.contentOffset.y + top + theme.size.iconButton > headBottom);
  const iosTitle = isHeadHidden ? dive.site.name : '';
  return (
    <>
      <Stack.Screen
        options={{
          title: Platform.OS === 'ios' ? iosTitle : `Plongée n° ${dive.number}`,
          // « Modifier » joins it with the edit of a dive (M2, lot 5).
          ...headerMenu([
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

/** Screen 22: deleted here or on the web, or a link to a dive that is not in this log. */
function DiveNotFound() {
  const router = useRouter();
  return (
    <Page>
      <EmptyState
        icon="search"
        title="Plongée introuvable"
        message="Cette plongée n’existe plus : elle a été supprimée, ici ou sur le web."
      >
        <Button label="Retour au carnet" onPress={() => router.dismissTo('/dives')} />
      </EmptyState>
    </Page>
  );
}
