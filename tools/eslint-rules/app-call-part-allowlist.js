'use strict';

module.exports = [
    {
        file: 'apps/mobile/src/app/subWebView/subWebViewRuntimeGate.ts',
        opens: ['@chatic/data-model'],
        reason: "Reads RELAY_CLOUD_ID. No package open to the mobile call part exports it, and re-exporting it from @chatic/runtime-mobile would put React Native in the gate's module graph; it leaves when the app's runtime wiring moves into src/config/.",
    },
];
