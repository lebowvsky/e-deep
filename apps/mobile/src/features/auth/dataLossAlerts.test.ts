import { Alert, Platform } from 'react-native';

import { confirmDiverChange, confirmErase, confirmSignOut } from './dataLossAlerts';

const initialOS = Platform.OS;
let alert: jest.SpiedFunction<typeof Alert.alert>;

beforeEach(() => {
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => {
  Platform.OS = initialOS;
});

const labels = () => alert.mock.lastCall?.[2]?.map(({ text }) => text);

it('makes the sync the main button of Android, which gives them their role by position', () => {
  Platform.OS = 'android';

  confirmSignOut('here', 3, { onSync: jest.fn(), onSignOut: jest.fn() });

  expect(labels()).toEqual(['Se déconnecter quand même', 'Annuler', 'Synchroniser d’abord']);
});

it('erases a device with nothing to lose', () => {
  confirmErase(0, jest.fn());

  expect(alert.mock.lastCall?.[1]).toBe(
    'Ton compte et ton carnet restent intacts sur E-Deep. Tout ce qui est sur cet appareil sera effacé.',
  );
  expect(labels()).toEqual(['Annuler', 'Effacer']);
});

it('keeps the data of the previous account when the alert is dismissed', async () => {
  const answer = confirmDiverChange(null);

  expect(alert.mock.lastCall?.[1]).toContain('Les modifications non synchronisées seront perdues.');
  alert.mock.lastCall?.[3]?.onDismiss?.();

  await expect(answer).resolves.toBe(false);
});
