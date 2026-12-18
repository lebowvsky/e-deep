import { appVariant, variantFromExtra, variantOf } from './variant';

const mockExpoConfig: { extra?: unknown } = {};

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockExpoConfig;
    },
  },
}));

describe('variantOf', () => {
  it.each(['development', 'preview', 'production'] as const)('keeps %s', (variant) => {
    expect(variantOf(variant)).toBe(variant);
  });

  it.each([undefined, null, '', 'dev', 'Development', 'staging', 42, {}])(
    'treats %p as production (D88)',
    (value) => {
      expect(variantOf(value)).toBe('production');
    },
  );
});

describe('variantFromExtra', () => {
  it('reads extra.variant', () => {
    expect(variantFromExtra({ variant: 'development' })).toBe('development');
  });

  it.each([undefined, null, 'development', {}, { variant: 'debug' }])(
    'falls back to production for %p',
    (extra) => {
      expect(variantFromExtra(extra)).toBe('production');
    },
  );
});

describe('appVariant', () => {
  afterEach(() => {
    delete mockExpoConfig.extra;
  });

  it('reads the variant from the app config', () => {
    mockExpoConfig.extra = { variant: 'preview' };
    expect(appVariant()).toBe('preview');
  });

  it('is production when the app config has no extra', () => {
    expect(appVariant()).toBe('production');
  });
});
