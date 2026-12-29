import { Marker } from '@maplibre/maplibre-react-native';
import { memo, type ComponentRef, type ReactElement, type Ref } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { isInSight, toScreen, type MapArea, type MapCamera } from '@/shared/ui/map/camera';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { SiteMarker } from '../map/clusters';
import { spokenCluster, spokenMarker } from '../siteText';

interface SiteMarkersProps {
  markers: readonly SiteMarker[];
  selectedId: string | null;
  /** Beside the selected marker, on the side with the most room; `null`: said elsewhere. */
  nameSide: 'left' | 'right' | null;
  onPress: (marker: SiteMarker) => void;
}

/** The markers of screen 40: a site with its dives, or a bubble with its sites. */
export const SiteMarkers = memo(function SiteMarkers({
  markers,
  selectedId,
  nameSide,
  onPress,
}: SiteMarkersProps) {
  return markers.map((marker) => {
    const { key, position, kind } = marker;
    const isSelected = kind === 'site' && marker.site.id === selectedId;
    return (
      <Marker
        key={key}
        id={key}
        lngLat={[position.longitude, position.latitude]}
        // By the native map: on Android a button in a marker gets no touch.
        onPress={() => onPress(marker)}
      >
        <View style={styles.target}>
          {kind === 'site' ? (
            <Site
              diveCount={marker.site.diveCount}
              isSelected={isSelected}
              name={isSelected && nameSide !== null ? marker.site.name : null}
              isNameOnLeft={nameSide === 'left'}
            />
          ) : (
            <View style={styles.cluster}>
              <Text style={styles.count}>{marker.sites.length}</Text>
            </View>
          )}
        </View>
      </Marker>
    );
  });
});

interface MarkerButtonsProps extends Pick<SiteMarkersProps, 'markers' | 'selectedId' | 'onPress'> {
  /** The button of the selected site, while in sight. */
  selectedRef: Ref<ComponentRef<typeof View>>;
  /** Where the map stopped. */
  camera: MapCamera;
  area: MapArea;
}

/**
 * The same markers for the screen readers, which do not see those of the native map: invisible buttons at
 * the same places, that leave the touches to it. Only those in sight, from north to south.
 */
export const MarkerButtons = memo(function MarkerButtons({
  markers,
  selectedId,
  selectedRef,
  onPress,
  camera,
  area,
}: MarkerButtonsProps) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {markers
        .filter(({ position }) => isInSight(position, camera, area))
        .map((marker) => {
          const { x, y } = toScreen(marker.position, camera, area);
          const place = { left: x - theme.hitTarget / 2, top: y - theme.hitTarget / 2 };
          const isSite = marker.kind === 'site';
          const isSelected = isSite && marker.site.id === selectedId;
          return (
            <View
              key={marker.key}
              {...(isSelected && { ref: selectedRef })}
              accessible
              accessibilityRole="button"
              accessibilityLabel={
                isSite ? spokenMarker(marker.site) : spokenCluster(marker.sites.length)
              }
              accessibilityState={isSite ? { selected: isSelected } : undefined}
              accessibilityActions={ACTIVATE}
              onAccessibilityAction={() => onPress(marker)}
              onAccessibilityTap={() => onPress(marker)}
              style={[styles.button, place]}
            />
          );
        })}
    </View>
  );
});

/** For TalkBack; VoiceOver has `onAccessibilityTap`, and would list it as one more action. */
const ACTIVATE = Platform.OS === 'android' ? [{ name: 'activate' }] : undefined;

interface SiteProps {
  diveCount: number;
  isSelected: boolean;
  name: string | null;
  isNameOnLeft: boolean;
}

function Site({ diveCount, isSelected, name, isNameOnLeft }: SiteProps): ReactElement {
  return (
    <>
      <View style={isSelected && styles.halo}>
        <View style={[styles.site, isSelected && styles.selected]}>
          <Text style={[styles.count, isSelected && styles.selectedCount]}>{diveCount}</Text>
        </View>
      </View>
      {name === null ? null : (
        <View
          style={[styles.lane, isNameOnLeft ? styles.laneOnLeft : styles.laneOnRight]}
          pointerEvents="none"
        >
          <View style={styles.name}>
            <Text style={styles.nameText} numberOfLines={1}>
              {name}
            </Text>
          </View>
        </View>
      )}
    </>
  );
}

/** Around the bubble of a group, and the selected site. */
const RING = theme.space[1];
/** 1.5 in the mockup, which no token gives. */
const OUTLINE = theme.size.avatarRing;
const HALO = (theme.hitTarget - theme.size.mapMarker) / 2;

const styles = StyleSheet.create({
  target: {
    minWidth: theme.hitTarget,
    minHeight: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  button: {
    position: 'absolute',
    width: theme.hitTarget,
    height: theme.hitTarget,
  },
  site: {
    minWidth: theme.size.mapMarker,
    minHeight: theme.size.mapMarker,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[1],
    borderWidth: OUTLINE,
    borderColor: theme.color.accent,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  selected: {
    backgroundColor: theme.color.accent,
  },
  halo: {
    padding: HALO,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.accentSoft,
  },
  cluster: {
    minWidth: theme.size.mapCluster + 2 * RING,
    minHeight: theme.size.mapCluster + 2 * RING,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[1],
    borderWidth: RING,
    borderColor: theme.color.surface3,
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface2,
  },
  count: {
    ...nativeTextVariant('initialsLg'),
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
  selectedCount: {
    color: theme.color.accentInk,
  },
  /** Room for the name beside the marker, whose width would otherwise cut it. */
  lane: {
    position: 'absolute',
    width: 6 * theme.hitTarget,
    flexDirection: 'row',
    paddingHorizontal: theme.space[2],
  },
  laneOnLeft: {
    right: '100%',
    justifyContent: 'flex-end',
  },
  laneOnRight: {
    left: '100%',
  },
  name: {
    flexShrink: 1,
    paddingVertical: theme.space[1] / 2,
    paddingHorizontal: theme.space[2],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.abyss,
  },
  nameText: {
    ...nativeTextVariant('badge'),
    color: theme.color.textHigh,
  },
});
