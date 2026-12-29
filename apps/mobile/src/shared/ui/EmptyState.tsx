import type { ComponentRef, ReactNode, Ref } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { nativeTextVariant, theme } from '@/theme/theme';

import { Icon, type IconName } from './Icon';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  message: string;
  /** For a screen that takes the place of another: the focus of the screen readers. */
  titleRef?: Ref<ComponentRef<typeof Text>>;
  /** Under other content, not alone on the screen: closer to it. */
  isInList?: boolean;
  /** Its action, when there is one. */
  children?: ReactNode;
}

/** A screen with nothing to list: empty, failed. */
export function EmptyState({
  icon,
  title,
  message,
  titleRef,
  isInList = false,
  children,
}: EmptyStateProps) {
  return (
    <View style={[styles.block, !isInList && styles.alone]}>
      <View style={styles.badge}>
        <Icon name={icon} size={theme.icon.empty} />
      </View>
      <Text ref={titleRef} style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      <Text style={styles.message}>{message}</Text>
      {children !== undefined ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignItems: 'center',
    gap: theme.space[2],
    paddingVertical: theme.space[7],
    paddingHorizontal: theme.space[5],
  },
  alone: {
    marginTop: theme.space[10],
  },
  badge: {
    width: theme.size.emptyBadge,
    height: theme.size.emptyBadge,
    marginBottom: theme.space[2],
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface1,
  },
  title: {
    ...nativeTextVariant('title'),
    color: theme.color.textHigh,
    textAlign: 'center',
  },
  message: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
    textAlign: 'center',
  },
  actions: {
    alignSelf: 'stretch',
    paddingTop: theme.space[4],
  },
});
