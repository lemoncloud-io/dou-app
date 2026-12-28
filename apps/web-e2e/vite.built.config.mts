import path from 'node:path';

import { mergeConfig } from 'vite';

import webConfig from '../web/vite.config.mts';
import { appModuleEntries } from './src/support/appModules';

const WEB_ROOT = path.resolve(import.meta.dirname, '../web');

export default mergeConfig(webConfig, {
    build: {
        minify: false,
        sourcemap: false,
        rollupOptions: {
            input: { index: path.join(WEB_ROOT, 'index.html'), ...appModuleEntries(WEB_ROOT) },
            preserveEntrySignatures: 'exports-only',
            output: {
                entryFileNames: (chunk: { name: string }) =>
                    chunk.name.startsWith('e2e-') ? 'assets/[name].js' : 'assets/[name]-[hash].js',
            },
        },
    },
});
