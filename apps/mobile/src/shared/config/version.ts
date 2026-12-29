import Constants from 'expo-constants';

/** The version of the app, as in the stores (`app.config.ts`); the build number needs a dependency. */
export function appVersion(): string | null {
  return Constants.expoConfig?.version ?? null;
}
