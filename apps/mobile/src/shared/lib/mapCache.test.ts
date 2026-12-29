import { clearMapCache, MapCachePurgeError } from './mapCache';

const mockReset = jest.fn(() => Promise.resolve());
jest.mock('@maplibre/maplibre-react-native', () => ({
  OfflineManager: { resetDatabase: () => mockReset() },
}));

describe('clearMapCache', () => {
  it('deletes the tiles, and quotes nothing of a failure', async () => {
    await clearMapCache();
    expect(mockReset).toHaveBeenCalledTimes(1);

    mockReset.mockRejectedValueOnce(new Error('/var/cache.db'));
    const error: unknown = await clearMapCache().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(MapCachePurgeError);
    expect(error).not.toHaveProperty('message', expect.stringContaining('cache.db'));
  });
});
