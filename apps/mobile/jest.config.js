/** Jest 30 + jest-expo (D60). */
module.exports = {
  preset: 'jest-expo',
  // pnpm keeps packages under node_modules/.pnpm; React Native, Expo and MapLibre ship untranspiled
  // code, standard-navigation (loaded by expo-router) is ESM only, and the workspace packages
  // (@e-deep/*) are TS sources: all of them must be transformed.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@maplibre/.*|@e-deep/.*|standard-navigation))',
  ],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  // A CI runner takes up to a minute for some suites: the first test of a file, which pays for the
  // module loading, can pass the default 5 s there while it takes a second locally.
  testTimeout: 15_000,
  // `pnpm test` runs every package at once on the same runner: Jest takes half the cores, so the web
  // suites' short `waitFor` delays are not starved while the mobile suites run.
  maxWorkers: '50%',
};
