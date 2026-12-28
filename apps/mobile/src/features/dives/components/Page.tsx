import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { theme } from '@/theme/theme';

/** A state without a list, scrolling like it: the native title needs it, and enlarged text too. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={pageStyles.screen}
      contentContainerStyle={pageStyles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      {children}
    </ScrollView>
  );
}

/** Shared with the list of the log. */
export const pageStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  content: {
    gap: theme.space[3],
    paddingHorizontal: theme.space[4],
    paddingBottom: theme.space[5],
  },
});
