import path from 'node:path';

import { defineConfig, loadConfigFromFile, mergeConfig } from 'vite';

import { appModuleEntries } from './src/support/appModules';

const WEB_ROOT = path.resolve(import.meta.dirname, '../web');

export default defineConfig(async env => {
    const web = await loadConfigFromFile(env, path.join(WEB_ROOT, 'vite.config.mts'));
    if (!web) throw new Error(`no Vite config in ${WEB_ROOT}`);
    return mergeConfig(web.config, {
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
});
