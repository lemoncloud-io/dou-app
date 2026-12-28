const appConfig = require('../../apps/mobile/metro.config');

module.exports = (async () => {
    const config = await appConfig;
    return { ...config, resolver: { ...config.resolver, useWatchman: false } };
})();
