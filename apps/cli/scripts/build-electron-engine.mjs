import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const { cliBuild, presetDefine, versionDefine } = createRequire(import.meta.url)('./bundle-options.cjs');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const outfile = resolve(process.argv[2] ?? join(root, 'apps/desktop/out/engine/engine.mjs'));

const define = { ...presetDefine(process.env), ...versionDefine(process.env) };
if (!define['process.env.DOU_BUILD_PRESETS']) {
    process.stderr.write(
        'build-electron-engine: no DOU_PRESET_DEV_ENV_FILE or DOU_PRESET_PROD_ENV_FILE, so the engine has no server and declines with no-server\n'
    );
}

await build(
    cliBuild(root, {
        entryPoints: [join(root, 'apps/cli/src/electronEngineMain.ts')],
        format: 'esm',
        target: 'node20',
        define,
        banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
        outfile,
    })
);
