import type { GeoPoint } from '@e-deep/client/model';
import { StyleSheet, View } from 'react-native';

import { theme } from '@/theme/theme';

import { BaseMap } from './BaseMap';
import { SITE_ZOOM } from './camera';
import { MapAttribution } from './MapAttribution';
import { useBasemapStyle } from './useBasemapStyle';

/**
 * Where a site is (screens 20 and 44), as an illustration: it does not move. Nothing without a network,
 * the page then says the same without it.
 */
export function MiniMap({ position }: { position: GeoPoint }) {
  const { mapStyle, isUnavailable, fail } = useBasemapStyle();
  if (isUnavailable) return null;
  return (
    <View style={styles.map} testID="mini-map">
      {mapStyle === undefined ? null : (
        <>
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <BaseMap
              // Its camera only starts there: a site moved on the web is another map.
              key={`${position.latitude},${position.longitude}`}
              mapStyle={mapStyle}
              start={{ center: position, zoom: SITE_ZOOM }}
              isStill
              onFail={fail}
            />
          </View>
          {/* The map is centred on the site: the marker is always in its middle. */}
          <View
            style={styles.site}
            pointerEvents="none"
            accessible
            accessibilityRole="image"
            accessibilityLabel="Carte, position du site"
          >
            <View style={styles.halo}>
              <View style={styles.dot} />
            </View>
          </View>
          <View style={styles.attribution} pointerEvents="box-none">
            <MapAttribution />
          </View>
        </>
      )}
    </View>
  );
}

const DOT = theme.space[4];

const styles = StyleSheet.create({
  map: {
    height: theme.size.miniMap,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.surface0,
    overflow: 'hidden',
  },
  site: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    padding: theme.space[2],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.accentSoft,
  },
  dot: {
    width: DOT,
    height: DOT,
    borderWidth: theme.size.avatarRing,
    borderColor: theme.color.accentInk,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.accent,
  },
  attribution: {
    position: 'absolute',
    right: theme.space[1],
    bottom: theme.space[1],
    left: theme.space[1],
  },
});
