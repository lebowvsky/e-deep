import { render, screen, userEvent } from '@testing-library/react-native';
import { Text } from 'react-native';

import { prepareDevice } from '@/shared/lib/devicePrivacy/prepareDevice';

import { DeviceGate } from './DeviceGate';

jest.mock('@/shared/lib/devicePrivacy/prepareDevice', () => ({ prepareDevice: jest.fn() }));

const app = <Text>Contenu de l’app</Text>;

beforeEach(() => {
  jest.mocked(prepareDevice).mockReset();
});

describe('DeviceGate', () => {
  it('renders nothing of the app while the device is being prepared', async () => {
    jest.mocked(prepareDevice).mockReturnValue(new Promise<void>(() => undefined));

    await render(<DeviceGate>{app}</DeviceGate>);

    expect(screen.queryByText('Contenu de l’app')).not.toBeOnTheScreen();
  });

  it('renders the app once the device is prepared', async () => {
    jest.mocked(prepareDevice).mockResolvedValue(undefined);

    await render(<DeviceGate>{app}</DeviceGate>);

    expect(await screen.findByText('Contenu de l’app')).toBeOnTheScreen();
  });

  it('stops on a failure, without the app, and retries on demand', async () => {
    jest.mocked(prepareDevice).mockRejectedValueOnce(new Error('keychain'));
    jest.mocked(prepareDevice).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();

    await render(<DeviceGate>{app}</DeviceGate>);

    expect(await screen.findByRole('header', { name: 'Démarrage impossible' })).toBeOnTheScreen();
    expect(screen.queryByText('Contenu de l’app')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(await screen.findByText('Contenu de l’app')).toBeOnTheScreen();
    expect(prepareDevice).toHaveBeenCalledTimes(2);
  });
});
