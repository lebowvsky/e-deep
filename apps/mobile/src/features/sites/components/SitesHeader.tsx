import { Platform, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SegmentedControl } from '@/shared/ui/SegmentedControl';
import { nativeTextVariant, theme } from '@/theme/theme';

export type SitesView = 'map' | 'list';

const VIEWS = [
  { value: 'map', label: 'Carte' },
  { value: 'list', label: 'Liste' },
] as const;

interface SitesHeaderProps {
  /** Absent while there is nothing to choose between. */
  view?: SitesView;
  onChange?: (view: SitesView) => void;
}

/**
 * The header of the « Sites » tab, by the app: a map does not scroll, so the large title of the system
 * would not fold, and it has no room for the choice.
 */
export function SitesHeader({ view, onChange }: SitesHeaderProps) {
  return (
    <SafeAreaView edges={TOP} style={styles.bar}>
      <View style={styles.row}>
        <Text style={styles.title} accessibilityRole="header">
          Sites
        </Text>
        {view === undefined || onChange === undefined ? null : (
          <View style={styles.choice}>
            <SegmentedControl options={VIEWS} value={view} onChange={onChange} />
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const TOP = ['top'] as const;

const styles = StyleSheet.create({
  bar: {
    backgroundColor: theme.color.abyss,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.space[4],
    minHeight: theme.size.segmented,
    paddingTop: Platform.OS === 'android' ? theme.space[3] : undefined,
    paddingBottom: theme.space[3],
    paddingHorizontal: theme.space[4],
  },
  title: {
    ...nativeTextVariant(Platform.OS === 'android' ? 'barTitle' : 'largeTitle'),
    flexGrow: 1,
    color: theme.color.textHigh,
  },
  choice: {
    flexBasis: '50%',
    flexGrow: 0,
  },
});
