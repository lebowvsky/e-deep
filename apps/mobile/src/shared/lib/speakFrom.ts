import type { ComponentRef } from 'react';
import { AccessibilityInfo, type View } from 'react-native';

/** Moves the focus of the screen readers. */
export function speakFrom(node: ComponentRef<typeof View> | null | undefined): void {
  if (node) AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
}
