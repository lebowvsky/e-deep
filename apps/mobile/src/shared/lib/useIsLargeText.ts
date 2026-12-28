import { useWindowDimensions } from 'react-native';

/** From this scale, two measures no longer fit side by side. */
const LARGE_TEXT_SCALE = 1.5;

/** The diver enlarged the text enough for one column. */
export function useIsLargeText(): boolean {
  return useWindowDimensions().fontScale >= LARGE_TEXT_SCALE;
}
