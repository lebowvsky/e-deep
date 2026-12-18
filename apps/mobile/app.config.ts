import type { ConfigContext, ExpoConfig } from 'expo/config';

type Variant = 'development' | 'preview' | 'production';

/**
 * D88: an unknown or missing variant is production, so a forgotten variable never allows cleartext.
 * Same rule as `variantOf` in src/shared/config/variant.ts (the app config loads apart from the app
 * code); both are tested.
 */
function variantOf(value: unknown): Variant {
  return value === 'development' || value === 'preview' ? value : 'production';
}

// Required by Expo to read the app config.
export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = variantOf(process.env.APP_VARIANT);
  const isDev = variant === 'development';
  // The development variant has its own identifier, to live next to the beta on one phone (D88).
  const id = isDev ? 'com.edeepdiving.app.dev' : 'com.edeepdiving.app';
  return {
    ...config,
    name: isDev ? 'E-Deep (dev)' : 'E-Deep',
    slug: 'e-deep',
    version: '0.1.0',
    scheme: isDev ? 'edeep-dev' : 'edeep',
    orientation: 'portrait',
    // Dark theme only (D17); expo-system-ui applies it on Android.
    userInterfaceStyle: 'dark',
    // Root view behind every screen (expo-system-ui): color.abyss of @e-deep/design-tokens, which
    // the app config cannot import. Avoids a light flash at launch and during transitions.
    backgroundColor: '#060C18',
    ios: {
      bundleIdentifier: id,
      supportsTablet: false,
      infoPlist: {
        // D88: cleartext only for development (LAN API, Metro); preview and production: HTTPS only.
        NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: isDev },
      },
    },
    android: {
      package: id,
      // D57: no Android backup of the database nor of SecureStore.
      allowBackup: false,
    },
    plugins: ['expo-router', '@maplibre/maplibre-react-native'],
    extra: { variant },
  };
};
