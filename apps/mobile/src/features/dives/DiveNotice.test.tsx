import { act, render, screen } from '@testing-library/react-native';
import { useIsFocused } from 'expo-router';
import { createContext, use, useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

import {
  DiveNoticeProvider,
  DiveNoticeToast,
  NOTICE_DURATION_MS,
  useDiveNotice,
} from './DiveNotice';

jest.mock('expo-router', () => ({ useIsFocused: jest.fn(() => true) }));

function Deleted() {
  const { setNotice } = useDiveNotice();
  useEffect(() => setNotice({ kind: 'deleted', number: 127 }), [setNotice]);
  return null;
}
const page = (isShown: boolean) => (
  <DiveNoticeProvider>
    <Deleted />
    {isShown ? <DiveNoticeToast kind="deleted" /> : null}
  </DiveNoticeProvider>
);

it('is over in time even when its screen is left meanwhile', async () => {
  jest.useFakeTimers();
  const { rerender } = await render(page(true));
  expect(screen.getByText('Plongée n° 127 supprimée')).toBeOnTheScreen();

  await rerender(page(false));
  await act(() => jest.advanceTimersByTimeAsync(NOTICE_DURATION_MS));
  await rerender(page(true));

  expect(screen.queryByText('Plongée n° 127 supprimée')).toBeNull();
  jest.useRealTimers();
});

it('is left to the screen in front', async () => {
  jest.mocked(useIsFocused).mockReturnValue(false);
  const { rerender } = await render(page(true));
  expect(screen.queryByText('Plongée n° 127 supprimée')).toBeNull();

  jest.mocked(useIsFocused).mockReturnValue(true);
  await rerender(page(true));
  expect(screen.getByText('Plongée n° 127 supprimée')).toBeOnTheScreen();
});

it('is not said again by the tab that comes to the front', async () => {
  const announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockClear()
    .mockImplementation(() => undefined);
  const InFront = createContext(false);
  jest.mocked(useIsFocused).mockImplementation(() => use(InFront));
  const tabs = (front: 'log' | 'sites') => (
    <DiveNoticeProvider>
      <Deleted />
      {(['log', 'sites'] as const).map((tab) => (
        <InFront key={tab} value={tab === front}>
          <DiveNoticeToast kind="deleted" />
        </InFront>
      ))}
    </DiveNoticeProvider>
  );
  const { rerender } = await render(tabs('sites'));
  expect(screen.getAllByText('Plongée n° 127 supprimée')).toHaveLength(1);
  await rerender(tabs('log'));

  expect(screen.queryByText('Plongée n° 127 supprimée')).toBeNull();
  expect(announce).toHaveBeenCalledTimes(1);
});
