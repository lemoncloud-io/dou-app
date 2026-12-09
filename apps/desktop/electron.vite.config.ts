import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import { defineConfig, externalizeDepsPlugin } from 'electron-vite';

const bridgesAlias = {
    '@chatic/bridge-client': resolve(__dirname, '../../libs/bridge/client/src/index.ts'),
    '@chatic/bridge-host': resolve(__dirname, '../../libs/bridge/host/src/index.ts'),
    '@chatic/bridge-messages': resolve(__dirname, '../../libs/foundation/bridge-messages/src/index.ts'),
    '@chatic/logger': resolve(__dirname, '../../libs/foundation/logger/src/index.ts'),
    '@chatic/host-desktop/agentContract': resolve(__dirname, '../../libs/host/desktop/src/agentContract.ts'),
    '@chatic/host-desktop/downloadsContract': resolve(__dirname, '../../libs/host/desktop/src/downloadsContract.ts'),
    '@chatic/host-desktop/loginItemContract': resolve(__dirname, '../../libs/host/desktop/src/loginItemContract.ts'),
    '@chatic/host-desktop/updater': resolve(__dirname, '../../libs/host/desktop/src/updater.ts'),
    '@chatic/host-desktop': resolve(__dirname, '../../libs/host/desktop/src/index.ts'),
    '@chatic/mini-app-host': resolve(__dirname, '../../libs/mini-app/host/src/index.ts'),
    '@chatic/mini-app-protocol': resolve(__dirname, '../../libs/mini-app/protocol/src/index.ts'),
    '@chatic/push-desktop': resolve(__dirname, '../../libs/push/desktop/src/index.ts'),
    '@chatic/storage-safe-storage': resolve(__dirname, '../../libs/storage/safe-storage/src/index.ts'),
};

const engineBundle = {
    name: 'dou-engine-bundle',
    closeBundle: () => {
        execFileSync(
            process.execPath,
            [
                resolve(__dirname, '../cli/scripts/build-electron-engine.mjs'),
                resolve(__dirname, 'out/engine/engine.mjs'),
            ],
            { stdio: 'inherit' }
        );
    },
};

export default defineConfig({
    main: {
        plugins: [externalizeDepsPlugin(), engineBundle],
        resolve: { alias: bridgesAlias },
        build: {
            lib: { entry: resolve(__dirname, 'src/main/index.ts') },
        },
    },
    preload: {
        plugins: [externalizeDepsPlugin()],
        resolve: { alias: bridgesAlias },
        build: {
            lib: {
                entry: {
                    index: resolve(__dirname, 'src/preload/index.ts'),
                    subWebView: resolve(__dirname, 'src/preload/subWebView.ts'),
                },
            },
        },
    },
});
