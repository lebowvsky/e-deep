import { act, render } from '@testing-library/react-native';
import { AccessibilityInfo, ScrollView, TextInput, View } from 'react-native';

import { createFieldNodes } from './fieldNodes';

const reduceMotion = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled');
const speakFrom = jest
  .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
  .mockImplementation(() => undefined);
beforeEach(() => jest.clearAllMocks());

it.each([
  [true, false],
  [false, true],
])('scrolls, « reduce motion » being %s, animated: %s', async (isReduced, animated) => {
  reduceMotion.mockResolvedValue(isReduced);
  const nodes = createFieldNodes<'notes'>();
  const scrollTo = jest.fn();
  await render(
    <ScrollView
      ref={(node) => {
        if (node !== null) jest.spyOn(node, 'scrollTo').mockImplementation(scrollTo);
        nodes.attachScroller(node);
      }}
    />,
  );
  await act(async () => {
    nodes.scrollToTop();
    await Promise.resolve();
  });

  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated });
});

it('points the screen readers at any field, and opens no keyboard', async () => {
  const nodes = createFieldNodes<'notes' | 'suitType'>();
  await render(
    <>
      <View ref={nodes.frameOf('notes')}>
        <TextInput ref={nodes.inputOf('notes')} testID="notes" />
      </View>
      <View ref={nodes.frameOf('suitType')} testID="suit" />
    </>,
  );
  const on = (testID: string) =>
    expect.objectContaining({ props: expect.objectContaining({ testID }) as unknown }) as unknown;

  nodes.pointAt('notes');
  expect(speakFrom).toHaveBeenLastCalledWith(on('notes'), 'focus');
  // A segmented choice, from the summary of the errors.
  nodes.focus('suitType');
  expect(speakFrom).toHaveBeenLastCalledWith(on('suit'), 'focus');
});
