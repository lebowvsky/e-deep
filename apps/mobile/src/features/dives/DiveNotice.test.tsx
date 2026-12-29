import { act, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';

import {
  DiveNoticeProvider,
  DiveNoticeToast,
  NOTICE_DURATION_MS,
  useDiveNotice,
} from './DiveNotice';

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
