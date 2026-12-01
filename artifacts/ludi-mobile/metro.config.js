const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The website keeps React 19.1; Expo owns React 19.3. All mobile imports,
// including workspace API hooks, must share Expo's React and query context.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (/^(react|react-dom|@tanstack\/react-query)(\/|$)/.test(moduleName)) {
    return context.resolveRequest(context, require.resolve(moduleName, { paths: [__dirname] }), platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};
module.exports = config;
