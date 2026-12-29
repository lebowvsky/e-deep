import { Pressable, StyleSheet, Text } from 'react-native';

import { openWebPage } from '@/shared/lib/openWebPage';
import { nativeTextVariant, theme } from '@/theme/theme';

const ATTRIBUTION = 'OpenFreeMap © OpenMapTiles Data from OpenStreetMap';
const COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

/** Who makes the basemap (D96), on every map: required by their licences. */
export function MapAttribution() {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={ATTRIBUTION}
      hitSlop={theme.space[3]}
      onPress={() => openWebPage(COPYRIGHT_URL, 'La licence est sur openstreetmap.org/copyright.')}
      style={styles.pill}
    >
      <Text style={styles.text}>{ATTRIBUTION}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'flex-start',
    paddingVertical: theme.space[1] / 2,
    paddingHorizontal: theme.space[2],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.abyss,
  },
  text: {
    ...nativeTextVariant('mapLabel'),
    color: theme.color.textMed,
  },
});
