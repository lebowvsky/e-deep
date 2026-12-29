import { render, screen, userEvent } from '@testing-library/react-native';
import { hide } from 'expo-splash-screen';
import { Text } from 'react-native';

import { prepareDevice } from '@/shared/lib/devicePrivacy/prepareDevice';

import { DeviceGate } from './DeviceGate';

jest.mock('@/shared/lib/devicePrivacy/prepareDevice', () => ({ prepareDevice: jest.fn() }));

jest.mock('expo-splash-screen', () => ({
  hide: jest.fn(),
  preventAutoHideAsync: jest.fn(() => Promise.resolve()),
}));

const app = <Text>Contenu de l’app</Text>;

beforeEach(() => {
  jest.mocked(prepareDevice).mockReset();
  jest.mocked(hide).mockClear();
});

describe('DeviceGate', () => {
  it('renders nothing of the app while the device is being prepared', async () => {
    jest.mocked(prepareDevice).mockReturnValue(new Promise<void>(() => undefined));

    await render(<DeviceGate>{app}</DeviceGate>);

    expect(screen.getByRole('image', { name: 'E-Deep' })).toBeOnTheScreen();
    expect(screen.queryByText('Contenu de l’app')).not.toBeOnTheScreen();
  });

  it('renders the app once the device is prepared', async () => {
    jest.mocked(prepareDevice).mockResolvedValue(undefined);

    await render(<DeviceGate>{app}</DeviceGate>);

    expect(await screen.findByText('Contenu de l’app')).toBeOnTheScreen();
    // The session is still to be read.
    expect(hide).not.toHaveBeenCalled();
  });

  it('stops on a failure, without the app, and retries on demand', async () => {
    jest.mocked(prepareDevice).mockRejectedValueOnce(new Error('keychain'));
    jest.mocked(prepareDevice).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();

    await render(<DeviceGate>{app}</DeviceGate>);

    expect(await screen.findByRole('header', { name: 'Démarrage impossible' })).toBeOnTheScreen();
    expect(hide).toHaveBeenCalled();
    expect(screen.queryByText('Contenu de l’app')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByText('Contenu de l’app')).toBeOnTheScreen();
    expect(prepareDevice).toHaveBeenCalledTimes(2);
  });

  it('stays on the failure screen with a busy button while the retry runs', async () => {
    jest.mocked(prepareDevice).mockRejectedValueOnce(new Error('keychain'));
    let finish: () => void = () => undefined;
    jest.mocked(prepareDevice).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    await render(<DeviceGate>{app}</DeviceGate>);

    await user.press(await screen.findByRole('button', { name: 'Réessayer' }));

    expect(screen.getByRole('header', { name: 'Démarrage impossible' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toHaveAccessibilityValue({
      text: 'en cours',
    });
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDisabled();

    finish();

    expect(await screen.findByText('Contenu de l’app')).toBeOnTheScreen();
  });

  it('asks the diver to retry, in the informal voice', async () => {
    jest.mocked(prepareDevice).mockRejectedValueOnce(new Error('keychain'));

    await render(<DeviceGate>{app}</DeviceGate>);

    expect(
      await screen.findByText(/Réessaie\. Si ça continue, redémarre ton téléphone\./),
    ).toBeOnTheScreen();
  });
});
