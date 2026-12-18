import Constants from 'expo-constants';

/** The build variant, set from `APP_VARIANT` by `app.config.ts` into `extra.variant` (D88). */
export type AppVariant = 'development' | 'preview' | 'production';

/** D88: anything but `development` or `preview` is production, the strictest configuration. Same rule as `variantOf` in app.config.ts. */
export function variantOf(value: unknown): AppVariant {
  return value === 'development' || value === 'preview' ? value : 'production';
}

/** The variant written in the `extra` of the app config; production when it is missing. */
export function variantFromExtra(extra: unknown): AppVariant {
  if (typeof extra !== 'object' || extra === null || !('variant' in extra)) return 'production';
  return variantOf(extra.variant);
}

/** The variant of the running build. */
export function appVariant(): AppVariant {
  const extra: unknown = Constants.expoConfig?.extra;
  return variantFromExtra(extra);
}
