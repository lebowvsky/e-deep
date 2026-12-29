import { render } from '@testing-library/react-native';
import { SymbolView } from 'expo-symbols';
import * as ReactNative from 'react-native';

import { Icon } from './Icon';

jest.mock('expo-symbols', () => ({ SymbolView: jest.fn(() => null) }));

const drawn = () => jest.mocked(SymbolView).mock.lastCall?.[0];

describe('Icon', () => {
  beforeEach(() => {
    jest
      .spyOn(ReactNative, 'useWindowDimensions')
      .mockReturnValue({ width: 400, height: 800, scale: 3, fontScale: 2 });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps its size on Android, where the system enlarges the glyph', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'android');
    await render(<Icon name="close" size={20} />);

    // Drawn at 10, enlarged twice by the system, in a box of 20.
    expect(drawn()).toMatchObject({ size: 10, style: { width: 20, height: 20 } });
  });

  it('leaves its size to iOS, which never enlarges it', async () => {
    await render(<Icon name="close" size={20} />);

    expect(drawn()).toMatchObject({ size: 20 });
    expect(drawn()?.style).toBeUndefined();
  });
});
