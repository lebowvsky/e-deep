import { formatClock } from '@e-deep/client/format';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { spokenTime } from '../../detailText';

interface SaveBarProps {
  label: string;
  busy: boolean;
  /** Epoch milliseconds, `null` without a draft. */
  draftSavedAt: number | null;
  onSave: () => void;
}

/** The main action, always in sight under the form (screen 30), and what is kept meanwhile. */
export function SaveBar({ label, busy, draftSavedAt, onSave }: SaveBarProps) {
  const clock = draftSavedAt === null ? null : formatClock(new Date(draftSavedAt));
  return (
    <SafeAreaView edges={BOTTOM} style={styles.bar}>
      <Button label={label} busy={busy} onPress={onSave} />
      {clock === null ? null : (
        <View
          accessible
          accessibilityLabel={`Brouillon enregistré sur l’appareil à ${spokenTime(clock)}`}
          style={styles.draft}
        >
          <Icon name="device" color={theme.color.textLow} />
          <Text style={styles.draftText}>{`Brouillon enregistré sur l’appareil · ${clock}`}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const BOTTOM = ['bottom'] as const;

const styles = StyleSheet.create({
  bar: {
    gap: theme.space[2],
    paddingTop: theme.space[3],
    paddingBottom: theme.space[2],
    paddingHorizontal: theme.space[4],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
    backgroundColor: theme.color.surface0,
  },
  draft: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.space[2],
  },
  draftText: {
    ...nativeTextVariant('caption'),
    flexShrink: 1,
    color: theme.color.textLow,
    fontVariant: ['tabular-nums'],
  },
});
