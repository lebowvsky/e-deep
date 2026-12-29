import type { DiveFormSection } from '@e-deep/client/dive-form';
import { describeDiveInLog } from '@e-deep/client/dives';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, ScrollView, type View } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { speakFrom } from '@/shared/lib/speakFrom';
import { headerMenu } from '@/shared/ui/headerMenu';
import { useHeadTitle } from '@/shared/ui/useHeadTitle';

import { useAbandonChange } from '../../hooks/useAbandonChange';
import { useDeleteDive } from '../../hooks/useDeleteDive';
import { useLogbook } from '../../hooks/useLogbook';
import { LOG_ROUTES, type LogTab } from '../../logRoutes';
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
export function DiveDetailScreen({ id, tab }: { id: string; tab: LogTab }) {
  return <LogGate>{(session) => <LoadedDive id={id} tab={tab} session={session} />}</LogGate>;
}

interface LoadedDiveProps {
  id: string;
  tab: LogTab;
  session: SignedInSession;
}

function LoadedDive({ id, tab, session }: LoadedDiveProps) {
  const { data, isError, refetch } = useLogbook(session);
  // The log as it was when the deletion began: the dive stays until its screen has left.
  const [leavingLog, setLeavingLog] = useState<LogbookDive[] | null>(null);
  const log = leavingLog ?? data;
  const askDelete = useDeleteDive(session, {
    tab,
    onStart: () => setLeavingLog(data ?? null),
    onFailure: () => setLeavingLog(null),
  });
  const title = useRef<ComponentRef<typeof View>>(null);
  const askAbandon = useAbandonChange(session, () => speakFrom(title.current));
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
  if (dive === undefined) return <DiveNotFound tab={tab} />;
  const onChosen = (isDeletion: boolean) => {
    setIsChoosing(false);
    if (!isDeletion) return;
    setLeavingLog(log);
    router.dismissTo(LOG_ROUTES[tab].home);
    setNotice({ kind: 'deleted', number: dive.number });
  };
  return (
    <>
      <ReadyDive
        titleRef={title}
        dive={dive}
        tab={tab}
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
  titleRef: Ref<ComponentRef<typeof View>>;
  dive: LogbookDive;
  tab: LogTab;
  log: LogbookDive[];
  onDelete: () => void;
  onAbandon: () => void;
  onChoose: () => void;
}

function ReadyDive({ titleRef, dive, tab, log, onDelete, onAbandon, onChoose }: ReadyDiveProps) {
  const router = useRouter();
  const insights = useMemo(() => describeDiveInLog(log, dive), [log, dive]);
  const { iosTitle, onHeadLayout, scrollProps } = useHeadTitle(dive.site.name);
  const edit = (section?: DiveFormSection) =>
    router.push({
      pathname: '/dives/[id]/edit',
      params: { id: dive.id, tab, ...(section === undefined ? {} : { section }) },
    });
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
        {...scrollProps}
      >
        <DiveDetail
          titleRef={titleRef}
          dive={dive}
          insights={insights}
          onEdit={edit}
          onAbandon={onAbandon}
          onChoose={onChoose}
          onHeadLayout={onHeadLayout}
          // In place of this one: « back » leads where the first dive was opened from.
          onOpen={(id) => router.replace({ pathname: LOG_ROUTES[tab].dive, params: { id } })}
          onOpenSite={() =>
            router.navigate({ pathname: LOG_ROUTES[tab].site, params: { id: dive.site.id } })
          }
        />
      </ScrollView>
      <DiveNoticeToast kind="saved" />
    </>
  );
}
