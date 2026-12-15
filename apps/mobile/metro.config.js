// SDK 52+ configures Metro for monorepos itself; pnpm isolated installs are supported since SDK 54
// (D60). No watchFolders nor nodeModulesPaths: Expo derives them from the workspace.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
