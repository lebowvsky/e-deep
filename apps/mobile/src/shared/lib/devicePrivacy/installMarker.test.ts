import { File } from 'expo-file-system';

import { clearSecureStore } from '@/shared/lib/secureStore/secureStore';

import { excludeFromBackup } from '../../../../modules/device-privacy';
import { ensureInstallMarker } from './installMarker';

const mockMarker = {
  exists: false,
  uri: 'file:///sandbox/Documents/.e-deep-installed',
  create: jest.fn(),
};

jest.mock('../../../../modules/device-privacy');
jest.mock('@/shared/lib/secureStore/secureStore', () => ({
  clearSecureStore: jest.fn(() => Promise.resolve()),
}));
jest.mock('expo-file-system', () => ({
  Paths: { document: 'document-directory' },
  File: jest.fn(() => mockMarker),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockMarker.exists = false;
});

describe('ensureInstallMarker', () => {
  it('looks for the marker in the documents directory', async () => {
    await ensureInstallMarker();

    expect(File).toHaveBeenCalledWith('document-directory', '.e-deep-installed');
  });

  it('first launch or reinstall: clears the secrets, then writes the marker out of the backup', async () => {
    await ensureInstallMarker();

    expect(clearSecureStore).toHaveBeenCalled();
    expect(mockMarker.create).toHaveBeenCalled();
    expect(jest.mocked(clearSecureStore).mock.invocationCallOrder[0]).toBeLessThan(
      mockMarker.create.mock.invocationCallOrder[0] ?? 0,
    );
    expect(excludeFromBackup).toHaveBeenCalledWith(mockMarker.uri);
  });

  it('marker present: clears nothing, still keeps the marker out of the backup', async () => {
    mockMarker.exists = true;

    await ensureInstallMarker();

    expect(clearSecureStore).not.toHaveBeenCalled();
    expect(mockMarker.create).not.toHaveBeenCalled();
    expect(excludeFromBackup).toHaveBeenCalledWith(mockMarker.uri);
  });

  it('writes no marker when the secrets could not be cleared, so the next launch retries', async () => {
    jest.mocked(clearSecureStore).mockRejectedValueOnce(new Error('keychain'));

    await expect(ensureInstallMarker()).rejects.toThrow('keychain');
    expect(mockMarker.create).not.toHaveBeenCalled();
  });
});
