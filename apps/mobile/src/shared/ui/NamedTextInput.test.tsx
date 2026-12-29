import { render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { NamedTextInput } from './NamedTextInput';

afterEach(() => jest.restoreAllMocks());

it('is named by its label on iOS', async () => {
  await render(<NamedTextInput name="Profondeur max, en mètres" value="21" />);

  const field = screen.getByDisplayValue('21');
  expect(field).toHaveProp('accessibilityLabel', 'Profondeur max, en mètres');
  expect(field).not.toHaveProp('accessibilityLabelledBy');
});

it('is named by another element on Android, where a filled field does not say its label', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  await render(<NamedTextInput name="Profondeur max, en mètres" value="21" />);

  const field = screen.getByDisplayValue('21');
  expect(field).not.toHaveProp('accessibilityLabel');
  const name = screen.getByLabelText('Profondeur max, en mètres');
  expect(field).toHaveProp('accessibilityLabelledBy', name.props.nativeID);
});
