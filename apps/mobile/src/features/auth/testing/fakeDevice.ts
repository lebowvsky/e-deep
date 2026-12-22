// The device storage of the session, faked in memory over the mocked phase 5 modules. A test file
// mocks `@/shared/lib/secureStore/secureStore`, `@/shared/lib/db/database` and
// `@/shared/lib/db/purge` (see the session tests), then calls `installFakeDevice()`.
import { openDiverDatabase } from '@/shared/lib/db/database';
import { hasLeftoverData, purgeLocalData, switchDiver } from '@/shared/lib/db/purge';
import { readDiverId, readToken, writeToken } from '@/shared/lib/secureStore/secureStore';

export interface FakeDevice {
  token: string | null;
  diverId: string | null;
  /** Whether a database key is stored: set by the test (the faked `openDiverDatabase` writes none). */
  dbKey: boolean;
}

/** Wires the mocks to one in-memory device, like the real modules (switchDiver purges another diver). */
export function installFakeDevice(initial: Partial<FakeDevice> = {}): FakeDevice {
  const device: FakeDevice = { token: null, diverId: null, dbKey: false, ...initial };
  const purge = () => {
    device.token = null;
    device.diverId = null;
    device.dbKey = false;
  };
  jest.mocked(readToken).mockImplementation(() => Promise.resolve(device.token));
  jest.mocked(writeToken).mockImplementation((token) => {
    device.token = token;
    return Promise.resolve();
  });
  jest.mocked(readDiverId).mockImplementation(() => Promise.resolve(device.diverId));
  jest
    .mocked(hasLeftoverData)
    .mockImplementation(() => Promise.resolve(device.diverId !== null || device.dbKey));
  jest.mocked(purgeLocalData).mockImplementation(() => {
    purge();
    return Promise.resolve();
  });
  jest.mocked(switchDiver).mockImplementation((diverId) => {
    const isOtherDiver = device.diverId !== null && device.diverId !== diverId;
    if (isOtherDiver || (device.diverId === null && device.dbKey)) purge();
    device.diverId = diverId;
    return Promise.resolve();
  });
  // Resolves `undefined`: the session never reads the database object; its calls tell what opened.
  jest.mocked(openDiverDatabase).mockReset();
  return device;
}
