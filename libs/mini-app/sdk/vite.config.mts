import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';
import { nxViteTsPaths } from '@nx/vite/plugins/nx-tsconfig-paths.plugin';

const outDir = '../../../dist/libs/chatic-apps-sdk';

/**
 * The published package: ES modules and CommonJS for the main entry and `./mock`, each with one
 * self-contained declaration file — no relative imports for a `nodenext` project to fail on, and no
 * internal file's declarations shipped — copied as `.d.cts` for CommonJS consumers. The sources import
 * nothing outside this library, so the declarations stand on their own. The script-tag build is
 * `vite.global.config.mts`, run after this one.
 */
export default defineConfig({
    root: __dirname,
    cacheDir: '../../../node_modules/.vite/libs/chatic-apps-sdk',
    plugins: [
        nxViteTsPaths(),
        dts({
            tsconfigPath: join(__dirname, 'tsconfig.lib.json'),
            entryRoot: 'src',
            rollupTypes: true,
        }),
        {
            name: 'publish-manifest',
            closeBundle() {
                for (const entry of ['index', 'mock']) {
                    copyFileSync(join(__dirname, outDir, `${entry}.d.ts`), join(__dirname, outDir, `${entry}.d.cts`));
                }
                copyFileSync(join(__dirname, 'package.publish.json'), join(__dirname, outDir, 'package.json'));
                const docs: [string, string][] = [
                    ['README', 'README'],
                    ['docs/guide/README', 'GUIDE'],
                    ['docs/guide/agent-rules', 'AGENTS'],
                ];
                for (const [source, shipped] of docs) {
                    copyFileSync(join(__dirname, `${source}.md`), join(__dirname, outDir, `${shipped}.md`));
                    copyFileSync(join(__dirname, `${source}.ko.md`), join(__dirname, outDir, `${shipped}.ko.md`));
                }
                mkdirSync(join(__dirname, outDir, 'skill'), { recursive: true });
                for (const name of ['SKILL.md', 'SKILL.ko.md']) {
                    copyFileSync(join(__dirname, 'skill', name), join(__dirname, outDir, 'skill', name));
                }
            },
        },
    ],
    build: {
        outDir,
        emptyOutDir: true,
        reportCompressedSize: false,
        lib: {
            entry: { index: 'src/index.ts', mock: 'src/mock.ts' },
        },
        rollupOptions: {
            output: [
                { format: 'es', entryFileNames: '[name].js', chunkFileNames: '[name]-[hash].js' },
                { format: 'cjs', entryFileNames: '[name].cjs', chunkFileNames: '[name]-[hash].cjs' },
            ],
        },
    },
});
