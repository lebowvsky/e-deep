import type { ConfigContext, ExpoConfig } from 'expo/config';

import { theme } from '@/theme/theme';

import appConfig, { darkAppTheme, dataExtractionRules } from '../../../app.config';

const context: ConfigContext = {
  projectRoot: '/app',
  staticConfigPath: null,
  packageJsonPath: null,
  config: {},
};

function configFor(variant: string | undefined): ExpoConfig {
  // process.env is untyped here: read it as unknown.
  const previous: unknown = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  try {
    return appConfig(context);
  } finally {
    if (typeof previous === 'string') process.env.APP_VARIANT = previous;
    else delete process.env.APP_VARIANT;
  }
}

describe('app.config (D57, D88)', () => {
  it('gives development its own identifier, name and scheme, and local cleartext on iOS', () => {
    const config = configFor('development');
    expect(config.ios?.bundleIdentifier).toBe('com.edeepdiving.app.dev');
    expect(config.android?.package).toBe('com.edeepdiving.app.dev');
    expect(config.name).toBe('E-Deep (dev)');
    expect(config.scheme).toBe('edeep-dev');
    expect(config.ios?.infoPlist?.NSAppTransportSecurity).toEqual({
      NSAllowsArbitraryLoads: false,
      NSAllowsLocalNetworking: true,
    });
    expect(config.extra).toEqual({ variant: 'development' });
  });

  it.each([
    ['preview', 'preview'],
    ['production', 'production'],
    ['missing', undefined],
    ['unknown', 'staging'],
    ['wrong case', 'Development'],
  ])('keeps the store identifier and HTTPS only when the variant is %s', (_label, value) => {
    const config = configFor(value);
    expect(config.ios?.bundleIdentifier).toBe('com.edeepdiving.app');
    expect(config.android?.package).toBe('com.edeepdiving.app');
    expect(config.name).toBe('E-Deep');
    expect(config.scheme).toBe('edeep');
    expect(config.ios?.infoPlist?.NSAppTransportSecurity).toEqual({
      NSAllowsArbitraryLoads: false,
      NSAllowsLocalNetworking: false,
    });
    expect(config.extra).toEqual({ variant: value === 'preview' ? 'preview' : 'production' });
  });

  it.each(['development', 'preview', undefined])(
    'excludes Android backups, paints the root view color.abyss and is in French (variant %s)',
    (value) => {
      const config = configFor(value);
      expect(config.android?.allowBackup).toBe(false);
      expect(config.userInterfaceStyle).toBe('dark');
      expect(config.backgroundColor).toBe(theme.color.abyss);
      expect(config.ios?.infoPlist).toMatchObject({
        CFBundleDevelopmentRegion: 'fr',
        CFBundleLocalizations: ['fr'],
      });
    },
  );

  it.each(['development', 'preview', undefined])(
    'declares the icons and the splash screen, on the colours of the theme (variant %s)',
    (value) => {
      const { icon, ios, android, plugins } = configFor(value);
      const splash: unknown = plugins?.find((plugin) => plugin[0] === 'expo-splash-screen')?.[1];
      expect(android?.adaptiveIcon?.backgroundColor).toBe(theme.color.surface1);
      expect(splash).toMatchObject({
        image: './assets/splash-icon.png',
        backgroundColor: theme.color.abyss,
        imageWidth: theme.size.brandSymbol,
      });

      const { light, dark, tinted } = { ...(typeof ios?.icon === 'object' ? ios.icon : {}) };
      const images = [
        icon,
        light,
        dark,
        tinted,
        android?.adaptiveIcon?.foregroundImage,
        android?.adaptiveIcon?.monochromeImage,
        './assets/splash-icon.png',
      ];
      for (const image of images) {
        expect(image).toMatch(/^\.\/assets\/.+\.png$/);
        // Throws when the file is missing.
        expect(jest.requireActual(`../../../${String(image)}`)).toBeDefined();
      }
    },
  );

  it.each(['development', 'preview', undefined])(
    'removes the Android permissions the app does not use (variant %s)',
    (value) => {
      const blocked = configFor(value).android?.blockedPermissions;
      expect(blocked).toEqual([
        'android.permission.SYSTEM_ALERT_WINDOW',
        'android.permission.READ_MEDIA_IMAGES',
        'android.permission.READ_EXTERNAL_STORAGE',
        'android.permission.WRITE_EXTERNAL_STORAGE',
        'android.permission.ACCESS_FINE_LOCATION',
        'android.permission.ACCESS_COARSE_LOCATION',
      ]);
      // expo-screen-capture registers its callback at launch on Android 14+: blocked, it crashes.
      expect(blocked).not.toContain('android.permission.DETECT_SCREEN_CAPTURE');
    },
  );

  it('excludes every Android storage domain from the cloud backup and the device transfer', () => {
    const excludeAll = {
      exclude: [
        'root',
        'file',
        'database',
        'sharedpref',
        'external',
        'device_root',
        'device_file',
        'device_database',
        'device_sharedpref',
      ].map((domain) => ({ $: { domain, path: '.' } })),
    };
    expect(dataExtractionRules()).toEqual({
      'data-extraction-rules': { 'cloud-backup': [excludeAll], 'device-transfer': [excludeAll] },
    });
  });

  it('gives the Android theme a dark parent, whatever the setting of the phone', () => {
    const themeWith = (parent: string) => ({
      resources: { style: [{ $: { name: 'AppTheme', parent }, item: [] }] },
    });
    expect(darkAppTheme(themeWith('Theme.AppCompat.DayNight.NoActionBar'))).toEqual(
      themeWith('Theme.AppCompat.NoActionBar'),
    );
    expect(() => darkAppTheme({ resources: {} })).toThrow('AppTheme is missing');
  });

  it.each(['development', 'preview', undefined])(
    'registers the Android mods: data extraction, dark theme (variant %s)',
    (value) => {
      const config = configFor(value);
      expect(config).toHaveProperty('mods.android.manifest');
      expect(config).toHaveProperty('mods.android.dangerous');
      expect(config).toHaveProperty('mods.android.styles');
    },
  );
});
