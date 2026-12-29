import { useState } from 'react';
import {
  Platform,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { theme } from '@/theme/theme';

const SCROLL_THROTTLE_MS = 32;

/** iOS: the name at the top of a page goes up into the bar once the page scrolls past it. */
export function useHeadTitle(name: string) {
  const { top } = useSafeAreaInsets();
  const [headBottom, setHeadBottom] = useState(Infinity);
  const [isHeadHidden, setIsHeadHidden] = useState(false);
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIsHeadHidden(nativeEvent.contentOffset.y + top + theme.size.iconButton > headBottom);
  return {
    iosTitle: isHeadHidden ? name : '',
    onHeadLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
      setHeadBottom(layout.y + layout.height),
    scrollProps: {
      onScroll: Platform.OS === 'ios' ? onScroll : undefined,
      scrollEventThrottle: SCROLL_THROTTLE_MS,
    },
  };
}
