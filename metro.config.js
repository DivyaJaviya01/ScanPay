const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Customize Metro bundler for faster development
config.resolver.assetExts.push(
  // Add any additional asset extensions if needed
);

// Enable faster bundling for development
config.transformer.minifierConfig = {};

// Configure for faster development builds
config.watchFolders = [__dirname];

// Ignore native build artifacts (Gradle/CMake output inside node_modules).
// Metro's watcher crashes with ENOENT when CMake deletes its temp folders
// while a native build is running.
config.resolver.blockList = [
  /[\\/]android[\\/]\.cxx[\\/]/,
  /[\\/]android[\\/]build[\\/]/,
  /[\\/]android[\\/]\.gradle[\\/]/,
];

module.exports = config;
