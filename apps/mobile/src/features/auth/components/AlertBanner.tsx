import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

interface AlertBannerProps {
  message: string;
  tone?: 'danger' | 'warning';
  /**
   * What the screen readers say instead of a message that changes on its own (a countdown). It is
   * not a live region then: whoever shows it announces it, once.
   */
  spoken?: string | undefined;
  /** The screen readers go to it as it appears, instead of hearing it announced. */
  takesFocus?: boolean;
}

/** A failure above a form or an action, said once by the screen readers. */
export function AlertBanner({
  message,
  tone = 'danger',
  spoken,
  takesFocus = false,
}: AlertBannerProps) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (takesFocus && ref.current) {
      AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
    }
  }, [takesFocus, message]);

  const isWarning = tone === 'warning';
  const isLive = spoken === undefined && !takesFocus;
  return (
    <View
      ref={ref}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={spoken ?? message}
      accessibilityLiveRegion={isLive ? 'polite' : 'none'}
      style={[styles.banner, isWarning && styles.warning]}
    >
      <Icon
        name={isWarning ? 'warning' : 'error'}
        size={theme.iconSize.xl}
        color={isWarning ? theme.color.warning : theme.color.danger}
      />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: theme.space[3],
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.dangerSoft,
  },
  warning: {
    backgroundColor: theme.color.warningSoft,
  },
  message: {
    ...nativeTextVariant('secondary'),
    flex: 1,
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
});
