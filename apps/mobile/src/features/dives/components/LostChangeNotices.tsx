import { dismissLostChange } from '@e-deep/client/sync';
import { Alert, StyleSheet, Text, View } from 'react-native';

import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSync } from '@/features/sync/SyncProvider';
import { ConnectionClosingError } from '@/shared/lib/db/transaction';
import type { LostChange } from '@/shared/lib/localStore/logbook';
import { Icon } from '@/shared/ui/Icon';
import { InlineLink } from '@/shared/ui/InlineLink';
import { nativeTextVariant, theme } from '@/theme/theme';

import { lostChangeText } from '../lostChangeText';

interface LostChangeNoticesProps {
  session: SignedInSession;
  changes: LostChange[];
}

/** The changes lost with their dives (screen 63), at the top of the log until « J'ai compris ». */
export function LostChangeNotices({ session, changes }: LostChangeNoticesProps) {
  const { sendLocalWrite } = useSync();
  const dismiss = async ({ id, writtenAt }: LostChange) => {
    try {
      await dismissLostChange(session.localWrites, id, writtenAt);
      await sendLocalWrite();
    } catch (error) {
      // The session has ended: its screens are leaving.
      if (error instanceof ConnectionClosingError) return;
      Alert.alert('L’avis n’a pas pu être retiré', 'Réessaie.');
    }
  };

  if (changes.length === 0) return null;
  return (
    <View style={styles.notices}>
      {changes.map((change) => (
        <Notice key={change.id} change={change} onDismiss={() => void dismiss(change)} />
      ))}
    </View>
  );
}

function Notice({ change, onDismiss }: { change: LostChange; onDismiss: () => void }) {
  const { icon, title, message } = lostChangeText(change);
  return (
    <View style={styles.notice}>
      <Icon
        name={icon}
        size={theme.iconSize.xl}
        color={icon === 'warning' ? theme.color.warning : theme.color.textMed}
      />
      <View style={styles.content}>
        <View accessible style={styles.texts}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
        </View>
        <InlineLink label="J’ai compris" onPress={onDismiss} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  notices: {
    gap: theme.space[3],
    paddingBottom: theme.space[3],
  },
  notice: {
    flexDirection: 'row',
    gap: theme.space[3],
    paddingTop: theme.space[4],
    paddingBottom: theme.space[1],
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  content: { flex: 1 },
  texts: { gap: theme.space[1] },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  message: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
});
