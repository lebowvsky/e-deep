import {
  Camera,
  LogManager,
  Map,
  type CameraRef,
  type StyleSpecification,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { useEffect, type ReactNode, type Ref } from 'react';
import { StyleSheet, View, type NativeSyntheticEvent } from 'react-native';

import { onMapCacheClearing } from '@/shared/lib/mapCache';

import type { MapCamera } from './camera';
import { MAX_ZOOM, MIN_ZOOM } from './camera';

// Its messages may quote the tiles asked for, hence the places looked at: none goes to the JS console. On
// Android the library writes its warnings to logcat by itself, which nothing here prevents.
LogManager.onLog(() => true);

type MoveEvent = NativeSyntheticEvent<ViewStateChangeEvent>;

interface BaseMapProps {
  mapStyle: StyleSpecification;
  /** Where it starts; `cameraRef` moves it afterwards. */
  start: MapCamera;
  cameraRef?: Ref<CameraRef>;
  /** `isSettled`: the move is over. */
  onMove?: (camera: MapCamera, isSettled: boolean) => void;
  /** An illustration, in a page that scrolls: no touch moves it. */
  isStill?: boolean;
  /** The native map could not draw the style, or must go: the screen takes it away. */
  onFail: () => void;
  /** Markers. */
  children?: ReactNode;
}

/**
 * The native map (MapLibre), north up and flat. Hidden from the screen readers, to which it speaks English
 * and does not show its markers: the screen gives them its own elements.
 */
export function BaseMap({
  mapStyle,
  start,
  cameraRef,
  onMove,
  isStill = false,
  onFail,
  children,
}: BaseMapProps) {
  const follow = ({ nativeEvent: { center, zoom } }: MoveEvent, isSettled: boolean) => {
    const [longitude, latitude] = center;
    onMove?.({ center: { latitude, longitude }, zoom }, isSettled);
  };
  useEffect(() => onMapCacheClearing(onFail), [onFail]);
  return (
    <View
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={mapStyle}
        dragPan={!isStill}
        touchZoom={!isStill}
        doubleTapZoom={!isStill}
        doubleTapHoldZoom={!isStill}
        // Android: the default one is not cut by rounded corners, nor scrolled with its page.
        androidView={isStill ? 'texture' : 'surface'}
        touchRotate={false}
        touchPitch={false}
        compass={false}
        logo={false}
        // Drawn by `MapAttribution`.
        attribution={false}
        onRegionIsChanging={(event) => follow(event, false)}
        onRegionDidChange={(event) => follow(event, true)}
        onDidFailLoadingMap={onFail}
      >
        <Camera
          {...(cameraRef !== undefined && { ref: cameraRef })}
          initialViewState={{
            center: [start.center.longitude, start.center.latitude],
            zoom: start.zoom,
          }}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
        />
        {children}
      </Map>
    </View>
  );
}
