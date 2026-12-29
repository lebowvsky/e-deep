import type { ConfigContext, ExpoConfig } from 'expo/config';
import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withAndroidStyles,
  withDangerousMod,
  XML,
} from 'expo/config-plugins';

type Variant = 'development' | 'preview' | 'production';

/**
 * D88: an unknown or missing variant is production, so a forgotten variable never allows cleartext.
 * Same rule as `variantOf` in src/shared/config/variant.ts (the app config loads apart from the app
 * code); both are tested.
 */
function variantOf(value: unknown): Variant {
  return value === 'development' || value === 'preview' ? value : 'production';
}

/** Every storage domain of Android, credential-protected and device-protected. */
const ANDROID_DATA_DOMAINS = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref',
] as const;

/**
 * Permissions that dependencies merge into the manifest but the app never uses, removed from every
 * build (`tools:node="remove"`). Location comes from MapLibre and is unused until M4: M4 must
 * unblock what it needs (and justify it).
 * `DETECT_SCREEN_CAPTURE` stays: a normal permission, granted at install, that expo-screen-capture's
 * module needs on Android 14+ (it calls `registerScreenCaptureCallback` at launch and on each return
 * to the foreground, without a catch). Blocked, the app would crash with a SecurityException.
 */
export const ANDROID_BLOCKED_PERMISSIONS = [
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
];

/** `res/xml/data_extraction_rules.xml`: nothing goes to the cloud backup nor to a new device. */
export function dataExtractionRules(): XML.XMLObject {
  const excludeAll = {
    exclude: ANDROID_DATA_DOMAINS.map((domain) => ({ $: { domain, path: '.' } })),
  };
  return {
    'data-extraction-rules': { 'cloud-backup': [excludeAll], 'device-transfer': [excludeAll] },
  };
}

/**
 * D57: from Android 12, `allowBackup: false` no longer stops the device-to-device transfer; only
 * data extraction rules do. Excludes every domain from both.
 */
const withNoDataExtraction: ConfigPlugin = (expoConfig) => {
  const withRules = withDangerousMod(expoConfig, [
    'android',
    async (modConfig) => {
      const resources = await AndroidConfig.Paths.getResourceFolderAsync(
        modConfig.modRequest.projectRoot,
      );
      await XML.writeXMLAsync({
        path: `${resources}/xml/data_extraction_rules.xml`,
        xml: dataExtractionRules(),
      });
      return modConfig;
    },
  ]);
  return withAndroidManifest(withRules, (modConfig) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(modConfig.modResults);
    application.$['android:dataExtractionRules'] = '@xml/data_extraction_rules';
    return modConfig;
  });
};

/**
 * D17: the theme Expo generates follows the light or dark setting of the phone when the activity is
 * created; expo-system-ui sets it dark just after, too late for the alerts. Its dark parent instead.
 */
export function darkAppTheme(
  styles: AndroidConfig.Resources.ResourceXML,
): AndroidConfig.Resources.ResourceXML {
  const appTheme = styles.resources.style?.find(({ $ }) => $.name === 'AppTheme');
  if (appTheme === undefined) throw new Error('AppTheme is missing from styles.xml.');
  appTheme.$.parent = 'Theme.AppCompat.NoActionBar';
  return styles;
}

const withDarkTheme: ConfigPlugin = (expoConfig) =>
  withAndroidStyles(expoConfig, (modConfig) => {
    modConfig.modResults = darkAppTheme(modConfig.modResults);
    return modConfig;
  });

// Required by Expo to read the app config.
export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = variantOf(process.env.APP_VARIANT);
  const isDev = variant === 'development';
  // The development variant has its own identifier, to live next to the beta on one phone (D88).
  const id = isDev ? 'com.edeepdiving.app.dev' : 'com.edeepdiving.app';
  const appConfig: ExpoConfig = {
    ...config,
    name: isDev ? 'E-Deep (dev)' : 'E-Deep',
    slug: 'e-deep',
    version: '0.1.0',
    scheme: isDev ? 'edeep-dev' : 'edeep',
    orientation: 'portrait',
    // D94, D95: `assets/`, from the validated kit. The name stays « E-Deep ».
    icon: './assets/icon.png',
    // Dark theme only (D17); expo-system-ui applies it on Android.
    userInterfaceStyle: 'dark',
    // Root view behind every screen (expo-system-ui): color.abyss of @e-deep/design-tokens, which
    // the app config cannot import. Avoids a light flash at launch and during transitions.
    backgroundColor: '#060C18',
    ios: {
      bundleIdentifier: id,
      icon: {
        light: './assets/icon.png',
        dark: './assets/icon-ios-dark.png',
        tinted: './assets/icon-ios-tinted.png',
      },
      supportsTablet: false,
      infoPlist: {
        // The only language of the app: VoiceOver reads it with a French voice, and the texts of the
        // system in it (« Retour », « Copier ») are French.
        CFBundleDevelopmentRegion: 'fr',
        CFBundleLocalizations: ['fr'],
        // D88: cleartext only for development (LAN API, Metro); preview and production: HTTPS only.
        NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: isDev },
      },
    },
    android: {
      package: id,
      adaptiveIcon: {
        foregroundImage: './assets/adaptive-foreground.png',
        monochromeImage: './assets/adaptive-monochrome.png',
        // color.surface1 of @e-deep/design-tokens.
        backgroundColor: '#122544',
      },
      // D57: no Android backup of the database nor of SecureStore.
      allowBackup: false,
      blockedPermissions: ANDROID_BLOCKED_PERMISSIONS,
    },
    plugins: [
      'expo-router',
      '@maplibre/maplibre-react-native',
      // D57: SQLCipher replaces SQLite, so `PRAGMA key` encrypts the database (checked at each open
      // through `PRAGMA cipher_version`).
      ['expo-sqlite', { useSQLCipher: true }],
      // The symbol of the start-up screen (50), which follows it: size.brandSymbol on color.abyss.
      [
        'expo-splash-screen',
        { image: './assets/splash-icon.png', imageWidth: 120, backgroundColor: '#060C18' },
      ],
    ],
    extra: { variant },
  };
  return withDarkTheme(withNoDataExtraction(appConfig));
};
