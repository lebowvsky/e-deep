/** Without the native map, absent under Jest. */
export const clearMapCache = jest.fn(() => Promise.resolve());
export const onMapCacheClearing = jest.fn(() => () => undefined);
