// Ids of the sync compared without case: a UUID is the same in upper and lower case, and the
// server may write back in lower case an id the client sent in another (D-45, `normalizeUuid` of
// the API). Every comparison, set and key of the client sync goes through `syncIdKey`.

/** The form of `id` its comparisons use: lower case. */
export const syncIdKey = (id: string): string => id.toLowerCase();

/** Whether `left` and `right` name the same record. */
export const sameSyncId = (left: string, right: string): boolean =>
  syncIdKey(left) === syncIdKey(right);
