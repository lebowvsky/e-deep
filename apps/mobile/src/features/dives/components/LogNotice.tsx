import type { ComponentRef, ReactNode, Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { LogNoticeText } from '../noticeText';

interface LogNoticeProps {
  /** What it says, read as one. */
  ref?: Ref<ComponentRef<typeof View>>;
  notice: LogNoticeText;
  /** Its links. */
  children: ReactNode;
}

/** Something to be told once, at the top of the log (screen 63). */
export function LogNotice({ ref, notice: { icon, title, message }, children }: LogNoticeProps) {
  return (
    <View style={styles.notice}>
      <Icon
        name={icon}
        size={theme.iconSize.xl}
        color={icon === 'warning' ? theme.color.warning : theme.color.textMed}
      />
      <View style={styles.content}>
        <View ref={ref} accessible style={styles.texts}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
        </View>
        <View style={styles.links}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
  links: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: theme.space[5],
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
  message: {
    ...nativeTextVariant('secondary'),
    color: theme.color.textMed,
  },
});
