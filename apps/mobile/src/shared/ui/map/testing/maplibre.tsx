// For `jest.mock('@maplibre/maplibre-react-native', …)`: the native map does not exist under Jest. Views in
// its place, and a camera whose moves the tests can read.
import { useImperativeHandle, type ReactNode, type Ref } from 'react';
import { View } from 'react-native';

interface CameraMove {
  center: [longitude: number, latitude: number];
  zoom: number;
}

export const cameraMoves = {
  easeTo: jest.fn<void, [CameraMove]>(),
  jumpTo: jest.fn<void, [CameraMove]>(),
};

export function Map({ children, ...props }: { children?: ReactNode }) {
  return (
    <View testID="map" {...props}>
      {children}
    </View>
  );
}

export function Camera({ ref, ...props }: { ref?: Ref<typeof cameraMoves> }) {
  useImperativeHandle(ref, () => cameraMoves);
  return <View testID="camera" {...props} />;
}

export function Marker({ children, ...props }: { children?: ReactNode }) {
  return (
    <View testID="marker" {...props}>
      {children}
    </View>
  );
}

export const LogManager = { onLog: jest.fn() };
export const OfflineManager = { resetDatabase: jest.fn(() => Promise.resolve()) };
