import type { CameraRef, StyleSpecification } from '@maplibre/maplibre-react-native';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { pageStyles } from '@/features/dives/components/Page';
import { speakFrom } from '@/shared/lib/speakFrom';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { BaseMap } from '@/shared/ui/map/BaseMap';
import {
  cameraFor,
  cameraToReveal,
  clampZoom,
  toScreen,
  type MapArea,
  type MapCamera,
} from '@/shared/ui/map/camera';
import { MapAttribution } from '@/shared/ui/map/MapAttribution';
import { useBasemapStyle } from '@/shared/ui/map/useBasemapStyle';
import { theme } from '@/theme/theme';

import type { LocalSite } from '../localSites';
import {
  clusterLevel,
  isPlaced,
  markersAt,
  zoomToSplit,
  type PlacedSite,
  type SiteMarker,
} from '../map/clusters';
import { MapControls } from './MapControls';
import { MarkerButtons, SiteMarkers } from './SiteMarkers';
import { SitePreview } from './SitePreview';

const UNAVAILABLE = 'Carte indisponible';

interface SitesMapProps {
  sites: readonly LocalSite[];
  recordDepthM: number | null;
  onShowList: () => void;
  onOpenSite: (id: string) => void;
  onOpenDive: (id: string) => void;
}

/** The sites on the map (screens 40 to 42). The list says the same: the map is never the only way. */
export function SitesMap({ sites, ...props }: SitesMapProps) {
  const placed = useMemo(() => sites.filter(isPlaced), [sites]);
  if (placed.length === 0) {
    return (
      <Instead
        icon="noPosition"
        title="Aucun site sur la carte"
        message="Ajoute les coordonnées de tes sites sur le web pour les voir sur la carte."
        onShowList={props.onShowList}
      />
    );
  }
  return <PlacedSites {...props} sites={placed} />;
}

interface PlacedSitesProps extends SitesMapProps {
  sites: PlacedSite[];
}

function PlacedSites({ sites, onShowList, ...props }: PlacedSitesProps) {
  const { mapStyle, isUnavailable, fail } = useBasemapStyle();
  /** Known once laid out: the first camera depends on it. */
  const [size, setSize] = useState<Omit<MapArea, 'covered'> | null>(null);

  if (isUnavailable) return <Unavailable onShowList={onShowList} />;
  return (
    <View
      testID="sites-map"
      style={styles.map}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize({ width: layout.width, height: layout.height })
      }
    >
      {mapStyle === undefined || size === null ? null : (
        <LoadedMap {...props} sites={sites} mapStyle={mapStyle} size={size} onFail={fail} />
      )}
    </View>
  );
}

interface LoadedMapProps extends Pick<SitesMapProps, 'recordDepthM' | 'onOpenSite' | 'onOpenDive'> {
  sites: PlacedSite[];
  mapStyle: StyleSpecification;
  size: Omit<MapArea, 'covered'>;
  onFail: () => void;
}

function LoadedMap({
  sites,
  recordDepthM,
  mapStyle,
  size,
  onFail,
  onOpenSite,
  onOpenDive,
}: LoadedMapProps) {
  const insets = useSafeAreaInsets();
  // Only iOS draws the bar of the tabs over the screen.
  const bottom = Platform.OS === 'ios' ? insets.bottom : 0;
  const showAll = (covered: number) =>
    cameraFor(
      sites.map(({ position }) => position),
      { ...size, covered },
    );
  const [start] = useState(() => showAll(bottom));
  const camera = useRef<CameraRef>(null);
  /** Where the map is, followed without drawing the screen again at each frame. */
  const current = useRef(start);
  const [level, setLevel] = useState(() => clusterLevel(start?.zoom ?? 0));
  const markers = useMemo(() => markersAt(sites, level), [sites, level]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nameSide, setNameSide] = useState<'left' | 'right'>('left');
  const [isPreviewed, setIsPreviewed] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(0);
  /** Tall with a large text: it must not hide the markers either. */
  const [attributionHeight, setAttributionHeight] = useState(0);
  // Gone when a sync takes the site away.
  const selected = sites.find(({ id }) => id === selectedId) ?? null;
  const previewed = isPreviewed ? selected : null;
  const covered = previewed === null ? bottom : sheetHeight;

  const move = useCallback((target: MapCamera | null) => {
    if (target === null) return;
    current.current = target;
    const center: [number, number] = [target.center.longitude, target.center.latitude];
    void AccessibilityInfo.isReduceMotionEnabled().then((isReduced) => {
      if (isReduced) camera.current?.jumpTo({ center, zoom: target.zoom });
      else {
        const duration = theme.motion.duration.slow;
        camera.current?.easeTo({ center, zoom: target.zoom, duration });
      }
    });
  }, []);

  // The sheet that opens must not hide the site it is about.
  // By value: each sync makes new positions, and must not bring back a map moved since.
  const latitude = previewed?.position.latitude;
  const longitude = previewed?.position.longitude;
  useEffect(() => {
    if (
      latitude === undefined ||
      longitude === undefined ||
      sheetHeight === 0 ||
      current.current === null
    )
      return;
    const area = { ...size, covered: sheetHeight + attributionHeight };
    move(cameraToReveal({ latitude, longitude }, current.current, area));
  }, [latitude, longitude, sheetHeight, attributionHeight, size, move]);

  const [settled, setSettled] = useState(start);
  const onMove = useCallback((next: MapCamera, isSettled: boolean) => {
    current.current = next;
    setLevel(clusterLevel(next.zoom));
    if (isSettled) setSettled(next);
  }, []);

  const press = useCallback(
    (marker: SiteMarker) => {
      if (marker.kind === 'site') {
        setSelectedId(marker.site.id);
        setIsPreviewed(true);
        return;
      }
      move({ center: marker.position, zoom: zoomToSplit(marker.sites, level) });
    },
    [level, move],
  );

  const selectedButton = useRef<ComponentRef<typeof View>>(null);
  const closePreview = useCallback(() => {
    speakFrom(selectedButton.current);
    setIsPreviewed(false);
    setSheetHeight(0);
    if (selected === null || current.current === null) return;
    const { x } = toScreen(selected.position, current.current, { ...size, covered: 0 });
    setNameSide(x < size.width / 2 ? 'right' : 'left');
  }, [selected, size]);

  const zoomBy = (step: number) => {
    if (current.current === null) return;
    const { center, zoom } = current.current;
    move({ center, zoom: clampZoom(zoom + step) });
  };

  if (start === null) return null;
  const aboveSheet = { bottom: covered };
  return (
    <>
      <BaseMap mapStyle={mapStyle} start={start} cameraRef={camera} onMove={onMove} onFail={onFail}>
        <SiteMarkers
          markers={markers}
          selectedId={selectedId}
          nameSide={isPreviewed ? null : nameSide}
          onPress={press}
        />
      </BaseMap>
      <MapControls
        onZoomIn={() => zoomBy(1)}
        onZoomOut={() => zoomBy(-1)}
        onShowAll={() => move(showAll(covered))}
      />
      {settled === null ? null : (
        <MarkerButtons
          markers={markers}
          selectedId={selectedId}
          selectedRef={selectedButton}
          onPress={press}
          camera={settled}
          area={{ ...size, covered }}
        />
      )}
      <View
        style={[styles.attribution, aboveSheet]}
        pointerEvents="box-none"
        onLayout={({ nativeEvent: { layout } }) => setAttributionHeight(layout.height)}
      >
        <MapAttribution />
      </View>
      {previewed === null ? null : (
        <SitePreview
          key={previewed.id}
          site={previewed}
          recordDepthM={recordDepthM}
          bottomInset={bottom}
          onLayout={({ nativeEvent: { layout } }) => setSheetHeight(layout.height)}
          onClose={closePreview}
          onOpenSite={onOpenSite}
          onOpenDive={onOpenDive}
        />
      )}
    </>
  );
}

/** Screen 42. */
function Unavailable({ onShowList }: { onShowList: () => void }) {
  const isFocused = useIsFocused();
  useEffect(() => {
    if (isFocused) AccessibilityInfo.announceForAccessibility(UNAVAILABLE);
  }, [isFocused]);
  return (
    <Instead
      icon="offline"
      title={UNAVAILABLE}
      message="La carte a besoin du réseau. Tes sites restent dans la liste."
      onShowList={onShowList}
    />
  );
}

interface InsteadProps extends Pick<
  Parameters<typeof EmptyState>[0],
  'icon' | 'title' | 'message'
> {
  onShowList: () => void;
}

/** In place of the map, the way to the list. */
function Instead({ onShowList, ...state }: InsteadProps) {
  return (
    <ScrollView
      style={pageStyles.screen}
      contentContainerStyle={pageStyles.content}
      contentInsetAdjustmentBehavior="automatic"
    >
      <EmptyState {...state}>
        <Button icon="list" label="Voir la liste" onPress={onShowList} />
      </EmptyState>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
    // The preview slides under its bottom edge.
    overflow: 'hidden',
    backgroundColor: theme.color.surface0,
  },
  attribution: {
    position: 'absolute',
    left: theme.space[3],
    right: theme.space[3],
    paddingBottom: theme.space[3],
  },
});
