import { formatTimeAgo } from '@e-deep/client/format';
import { useRouter } from 'expo-router';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import type { Sync } from '@/features/sync/SyncProvider';
import { noteOf, spokenTimeAgo } from '@/features/sync/syncStatus';
import type { UnlistedChange } from '@/shared/lib/localStore/logbook';
import { speakFrom } from '@/shared/lib/speakFrom';
import { useNow } from '@/shared/lib/useNow';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { InlineLink } from '@/shared/ui/InlineLink';
import { Sheet, SheetCloseButton, SheetHeader } from '@/shared/ui/Sheet';
import { nativeTextVariant, theme } from '@/theme/theme';

import { useAbandonChange } from '../hooks/useAbandonChange';
import { useLostChanges, useUnlistedChanges } from '../hooks/useLogbook';
import { syncDetailsOf, type BlockedItem, type SyncItem } from '../syncDetails';
import type { LogbookDive } from '../toLoggedDive';
import { ConflictChoice } from './ConflictChoice';

const NO_CHANGES: UnlistedChange[] = [];

interface SyncDetailsSheetProps {
  session: SignedInSession;
  sync: Sync;
  /** The whole log, whatever is searched. */
  dives: readonly LogbookDive[];
  onSync: () => void;
  onClose: () => void;
}

/** « Synchronisation » (screen 61): what the server does not have, and what to do about it. */
export function SyncDetailsSheet({ session, sync, dives, onSync, onClose }: SyncDetailsSheetProps) {
  const router = useRouter();
  const { data: unlisted, isError } = useUnlistedChanges(session);
  // Told on the log itself: only their failure is said here.
  const { isError: isLostError } = useLostChanges(session);
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  const abandon = useAbandonChange(session, () => speakFrom(titleRef.current));
  const { blocked, waiting } = syncDetailsOf(dives, unlisted ?? NO_CHANGES);

  const [choosingId, setChoosingId] = useState<string | null>(null);
  const [isBack, setIsBack] = useState(false);
  const backToList = () => {
    setChoosingId(null);
    setIsBack(true);
  };
  const choosing = dives.find(({ id }) => id === choosingId);

  const act = ({ id, action }: BlockedItem) => {
    if (action === 'choose') {
      setChoosingId(id);
      return;
    }
    if (action === 'abandon') {
      abandon(id);
      return;
    }
    onClose();
    router.navigate({
      pathname: action === 'fix' ? '/dives/[id]/edit' : '/dives/[id]',
      params: { id },
    });
  };

  if (choosing !== undefined) {
    return (
      // Android: back leaves the choice first, not the sheet.
      <Sheet key="sheet" onClose={Platform.OS === 'android' ? backToList : onClose}>
        <ConflictChoice
          session={session}
          dive={choosing}
          isReplacing
          onClose={backToList}
          onChosen={backToList}
        />
      </Sheet>
    );
  }
  return (
    <Sheet key="sheet" onClose={onClose}>
      <SheetHeader title="Synchronisation" titleRef={titleRef} isReplacing={isBack}>
        <SheetCloseButton onPress={onClose} />
      </SheetHeader>
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        <LastSync sync={sync} />
        {isError || isLostError ? (
          <Text style={styles.info}>Certaines modifications n’ont pas pu être lues.</Text>
        ) : null}
        {blocked.length > 0 ? (
          <Section title="Bloquées" count={blocked.length}>
            {blocked.map((item) => (
              <BlockedCard key={item.id} item={item} onAct={() => act(item)} />
            ))}
          </Section>
        ) : null}
        {waiting.length > 0 ? (
          <Section title="En attente" count={waiting.length}>
            <View style={styles.list}>
              {waiting.map((item, index) => (
                <WaitingRow key={item.id} item={item} isLast={index === waiting.length - 1} />
              ))}
            </View>
          </Section>
        ) : null}
      </ScrollView>
      {/* An outdated app cannot sync, however often it is asked to. */}
      {sync.issue === 'client-outdated' ? null : (
        <SafeAreaView edges={FOOTER_EDGES} style={styles.footer}>
          <Button
            icon="sync"
            label="Synchroniser maintenant"
            busy={sync.isRunning}
            onPress={onSync}
          />
        </SafeAreaView>
      )}
    </Sheet>
  );
}

function LastSync({ sync: { lastPulledAt, issue } }: { sync: Sync }) {
  const now = useNow();
  const timeAgo = lastPulledAt === null ? null : formatTimeAgo(lastPulledAt, now);
  const note = issue === null ? null : noteOf(issue);
  return (
    <>
      {timeAgo === null ? null : (
        <Text
          style={styles.info}
          accessibilityLabel={`Dernière synchronisation : ${spokenTimeAgo(timeAgo)}`}
        >
          Dernière synchronisation : {timeAgo}
        </Text>
      )}
      {issue === null ? null : (
        <Text style={[styles.info, styles.failure]}>Échec de la synchronisation</Text>
      )}
      {note === null ? null : <Text style={styles.info}>{note}</Text>}
    </>
  );
}

interface SectionProps {
  title: string;
  count: number;
  children: ReactNode;
}

function Section({ title, count, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <Text
        style={styles.sectionTitle}
        accessibilityRole="header"
        accessibilityLabel={`${title}, ${count}`}
      >
        {title} · {count}
      </Text>
      {children}
    </View>
  );
}

const ACTIONS = {
  fix: { label: 'Corriger', spoken: (dive: string) => `Corriger la ${dive}` },
  abandon: {
    label: 'Abandonner cette modification',
    spoken: (dive: string) => `Abandonner cette modification, ${dive}`,
  },
  choose: {
    label: 'Choisir une version',
    spoken: (dive: string) => `Choisir une version, ${dive}`,
  },
  open: { label: 'Voir la plongée', spoken: (dive: string) => `Voir la ${dive}` },
} as const;

function BlockedCard({ item, onAct }: { item: BlockedItem; onAct: () => void }) {
  const { icon, tone, action, title, spokenTitle, spokenDive, detail } = item;
  return (
    <View style={styles.card}>
      <Icon
        name={icon}
        size={theme.iconSize.xl}
        color={tone === 'danger' ? theme.color.danger : theme.color.warning}
      />
      <View style={styles.texts}>
        <View accessible accessibilityLabel={`${spokenTitle}, ${detail}`} style={styles.blocked}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.reason}>{detail}</Text>
        </View>
        <InlineLink
          label={ACTIONS[action].label}
          spoken={ACTIONS[action].spoken(spokenDive)}
          onPress={onAct}
        />
      </View>
    </View>
  );
}

function WaitingRow({ item, isLast }: { item: SyncItem; isLast: boolean }) {
  const { title, spokenTitle, detail } = item;
  return (
    <View
      accessible
      accessibilityLabel={`${spokenTitle}, ${detail.toLowerCase()}`}
      style={[styles.row, !isLast && styles.separated]}
    >
      <Icon name="waiting" size={theme.iconSize.xl} />
      <View style={styles.texts}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.kind}>{detail}</Text>
      </View>
    </View>
  );
}

const FOOTER_EDGES = ['bottom'] as const;

const styles = StyleSheet.create({
  body: { flex: 1 },
  content: {
    gap: theme.space[2],
    paddingTop: theme.space[2],
    paddingBottom: theme.space[5],
    paddingHorizontal: theme.space[5],
  },
  info: {
    ...nativeTextVariant('secondary'),
    paddingHorizontal: theme.space[1],
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  failure: { color: theme.color.danger },
  section: {
    gap: theme.space[2],
    paddingTop: theme.space[2],
  },
  sectionTitle: {
    ...nativeTextVariant('label'),
    paddingHorizontal: theme.space[1],
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
  card: {
    flexDirection: 'row',
    gap: theme.space[3],
    paddingTop: theme.space[3],
    paddingBottom: theme.space[1],
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  texts: { flex: 1 },
  blocked: { gap: theme.space[1] },
  title: {
    ...nativeTextVariant('body'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  reason: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
  },
  list: {
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  row: {
    minHeight: theme.size.rowCompact,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    paddingVertical: theme.space[2],
  },
  separated: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.line,
  },
  kind: {
    ...nativeTextVariant('caption'),
    color: theme.color.textLow,
  },
  footer: {
    paddingTop: theme.space[3],
    paddingHorizontal: theme.space[5],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
  },
});
