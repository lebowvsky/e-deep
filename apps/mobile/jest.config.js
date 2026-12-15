/** Jest 30 + jest-expo (D60). */
module.exports = {
  preset: 'jest-expo',
  // pnpm keeps packages under node_modules/.pnpm; React Native, Expo and MapLibre ship untranspiled
  // code, and the workspace packages (@e-deep/*) are TS sources: all of them must be transformed.
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@maplibre/.*|@e-deep/.*))',
  ],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
};
