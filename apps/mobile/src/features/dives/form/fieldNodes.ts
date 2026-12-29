import type { ComponentRef } from 'react';
import { AccessibilityInfo, type ScrollView, type TextInput, type View } from 'react-native';

import { theme } from '@/theme/theme';

type ViewNode = ComponentRef<typeof View>;
type InputNode = ComponentRef<typeof TextInput>;

/** Moves the focus of the screen readers. */
export function speakFrom(node: ViewNode | null | undefined): void {
  if (node) AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
}

/** What the form reaches on screen: its fields, and the list they scroll in. One per form. */
export function createFieldNodes<Field extends string>() {
  let scroller: ComponentRef<typeof ScrollView> | null = null;
  let content: ViewNode | null = null;
  const frames = new Map<Field, ViewNode | null>();
  const buttons = new Map<Field, ViewNode | null>();
  const inputs = new Map<Field, InputNode | null>();
  let top = 0;
  let height = 0;

  return {
    attachScroller: (node: ComponentRef<typeof ScrollView> | null) => {
      scroller = node;
    },
    attachContent: (node: ViewNode | null) => {
      content = node;
    },
    /** The whole field, with its label and its message. */
    frameOf: (field: Field) => (node: ViewNode | null) => {
      frames.set(field, node);
    },
    /** The button of a field with a picker. */
    buttonOf: (field: Field) => (node: ViewNode | null) => {
      buttons.set(field, node);
    },
    /** The input of a field typed on the keyboard. */
    inputOf: (field: Field) => (node: InputNode | null) => {
      inputs.set(field, node);
    },
    onScroll: (offset: number) => {
      top = offset;
    },
    onResize: (visibleHeight: number) => {
      height = visibleHeight;
    },
    /** The typed fields on screen just before and after `field`, in the order given. */
    neighboursOf: (field: Field, order: readonly Field[]) => {
      const shown = order.filter((other) => inputs.get(other));
      const index = shown.indexOf(field);
      return { previous: shown[index - 1] ?? null, next: shown[index + 1] ?? null };
    },
    scrollToTop: () => scroller?.scrollTo({ y: 0, animated: true }),
    /** Scrolls `node`, a part of the form, to the top. */
    revealFromTop: (node: ViewNode) => {
      if (content === null) return;
      node.measureLayout(content, (_x, y) =>
        scroller?.scrollTo({ y: Math.max(0, y - theme.space[4]), animated: true }),
      );
    },
    /** Scrolls just enough to show the whole field. */
    reveal: (field: Field) => {
      if (content === null) return;
      frames.get(field)?.measureLayout(content, (_x, y, _width, fieldHeight) => {
        const bottom = y + fieldHeight;
        // Long notes: the system follows the cursor.
        if (fieldHeight > height) return;
        // The system stops at the text itself, which hides the edge of the field.
        const edge = theme.space[2];
        if (y - edge >= top && bottom + edge <= top + height) return;
        const margin = theme.space[4];
        const target = y < top ? y - margin : bottom - height + margin;
        scroller?.scrollTo({ y: Math.max(0, target), animated: true });
      });
    },
    /** Opens the keyboard on a typed field; only points at one with a picker. */
    focus: (field: Field) => {
      const input = inputs.get(field);
      if (input) input.focus();
      else speakFrom(buttons.get(field));
    },
  };
}
