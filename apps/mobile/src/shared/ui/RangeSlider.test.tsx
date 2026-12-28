import { fireEvent, render, screen } from '@testing-library/react-native';

import { RangeSlider } from './RangeSlider';

const onChange = jest.fn();

const renderSlider = (value: readonly [number, number]) =>
  render(
    <RangeSlider
      min={0}
      max={60}
      step={5}
      value={value}
      onChange={onChange}
      labels={['minimum', 'maximum']}
      spokenValue={(depth) => `${depth} mètres`}
    />,
  );

const adjust = (thumb: string, actionName: string) =>
  fireEvent(screen.getByLabelText(thumb), 'accessibilityAction', { nativeEvent: { actionName } });

beforeEach(() => onChange.mockClear());

it('says each bound and moves it by one step', async () => {
  await renderSlider([20, 40]);
  expect(screen.getByLabelText('minimum')).toHaveAccessibilityValue({ text: '20 mètres' });

  await adjust('minimum', 'increment');
  await adjust('maximum', 'decrement');

  expect(onChange.mock.calls).toEqual([[[25, 40]], [[20, 35]]]);
});

it('keeps the bounds on the scale and one step apart', async () => {
  await renderSlider([0, 5]);

  await adjust('minimum', 'decrement');
  await adjust('minimum', 'increment');
  await adjust('maximum', 'decrement');

  expect(onChange).not.toHaveBeenCalled();
});
