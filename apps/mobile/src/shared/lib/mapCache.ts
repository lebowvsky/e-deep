import { OfflineManager } from '@maplibre/maplibre-react-native';

/** The native message may quote a path. */
export class MapCachePurgeError extends Error {
  override readonly name = 'MapCachePurgeError';
  constructor() {
    super('Could not delete the map cache');
  }
}

const mounted = new Set<() => void>();

/** Tells a drawn map to go away before the tiles do: it would write those still on their way. */
export function onMapCacheClearing(leave: () => void): () => void {
  mounted.add(leave);
  return () => void mounted.delete(leave);
}

/** For the native map to be gone. */
const LEAVING_MS = 100;

/**
 * Deletes the tiles that MapLibre keeps, not encrypted: they tell which places were looked at (D57).
 * The file goes and is made again empty, in a folder that MapLibre keeps out of the iCloud backup.
 */
export async function clearMapCache(): Promise<void> {
  if (mounted.size > 0) {
    mounted.forEach((leave) => leave());
    await new Promise<void>((resolve) => setTimeout(resolve, LEAVING_MS));
  }
  try {
    await OfflineManager.resetDatabase();
  } catch {
    throw new MapCachePurgeError();
  }
}
