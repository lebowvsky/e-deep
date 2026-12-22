import { protectAppSwitcher } from './appSwitcher';
import { ensureInstallMarker } from './installMarker';

jest.mock('./installMarker', () => ({ ensureInstallMarker: jest.fn(() => Promise.resolve()) }));
jest.mock('./appSwitcher', () => ({ protectAppSwitcher: jest.fn(() => Promise.resolve()) }));

// A fresh module per test: prepareDevice remembers its run for the whole launch.
function loadPrepareDevice(): () => Promise<void> {
  let prepare: (() => Promise<void>) | undefined;
  jest.isolateModules(() => {
    ({ prepareDevice: prepare } =
      jest.requireActual<typeof import('./prepareDevice')>('./prepareDevice'));
  });
  if (prepare === undefined) throw new Error('prepareDevice not loaded');
  return prepare;
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('prepareDevice', () => {
  it('checks the install marker before protecting the app switcher', async () => {
    await loadPrepareDevice()();

    expect(jest.mocked(ensureInstallMarker).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(protectAppSwitcher).mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('runs once per launch', async () => {
    const prepareDevice = loadPrepareDevice();

    await Promise.all([prepareDevice(), prepareDevice()]);
    await prepareDevice();

    expect(ensureInstallMarker).toHaveBeenCalledTimes(1);
  });

  it('does not protect the app switcher when the marker check fails, and runs again on retry', async () => {
    const prepareDevice = loadPrepareDevice();
    jest.mocked(ensureInstallMarker).mockRejectedValueOnce(new Error('keychain'));

    await expect(prepareDevice()).rejects.toThrow('keychain');
    expect(protectAppSwitcher).not.toHaveBeenCalled();

    await prepareDevice();
    expect(ensureInstallMarker).toHaveBeenCalledTimes(2);
    expect(protectAppSwitcher).toHaveBeenCalledTimes(1);
  });
});
