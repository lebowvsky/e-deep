import { StyleSheet, View } from 'react-native';

import { IconButton } from '@/shared/ui/IconButton';
import { theme } from '@/theme/theme';

interface MapControlsProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onShowAll: () => void;
}

/** What a pinch does, for those who cannot (critique, SC 2.5.7). */
export function MapControls({ onZoomIn, onZoomOut, onShowAll }: MapControlsProps) {
  return (
    <View style={styles.controls}>
      <View style={styles.group}>
        <IconButton icon="add" label="Agrandir la carte" isBright onPress={onZoomIn} />
        <IconButton icon="remove" label="Réduire la carte" isBright onPress={onZoomOut} />
      </View>
      <View style={styles.group}>
        <IconButton icon="showAll" label="Voir tous mes sites" isBright onPress={onShowAll} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: {
    position: 'absolute',
    top: theme.space[3],
    right: theme.space[3],
    gap: theme.space[3],
  },
  group: {
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.lineStrong,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface2,
  },
});
