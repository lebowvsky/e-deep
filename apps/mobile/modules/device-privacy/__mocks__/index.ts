// Manual mock of the native wrapper: `jest.mock('<path>/modules/device-privacy')` picks it up.
export const excludeFromBackup = jest.fn<void, [string]>();
export const isExcludedFromBackup = jest.fn<boolean | null, [string]>(() => true);
export const hideRecentsPreview = jest.fn<void, []>();
