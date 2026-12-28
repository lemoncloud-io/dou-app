const { execFileSync } = require('child_process');

const { workspaceRoot } = require('@nx/devkit');
const { FsTree } = require('nx/src/generators/tree');

const { findModuleLets } = require('../../../scripts/ratchet/runtime-module-state');

const adapter = require('./adapter');
const app = require('./app');
const feature = require('./feature');
const port = require('./port');
const runtimeModule = require('./runtime-module');

const AXES = ['layer:', 'platform:', 'formfactor:'];

const run = async (generator, options, tree = new FsTree(workspaceRoot, false)) => {
    await generator(tree, { skipFormat: true, skipSync: true, ...options });
    const changes = tree.listChanges();
    return {
        created: changes.filter(change => change.type === 'CREATE').map(change => change.path),
        updated: changes.filter(change => change.type === 'UPDATE').map(change => change.path),
        read: file => tree.read(file, 'utf-8'),
        tree,
    };
};

const TWICE = `
const { FsTree } = require('nx/src/generators/tree');
const [root, generator, first, second, ...files] = process.argv.slice(1);
const run = require(root + '/tools/generators/src/' + generator);
(async () => {
    const tree = new FsTree(root, false);
    await run(tree, { name: first, skipSync: true });
    await run(tree, { name: second, skipSync: true });
    process.stdout.write(JSON.stringify(files.map(file => tree.read(file, 'utf-8'))));
})().catch(error => {
    process.stderr.write(error.message);
    process.exit(1);
});
`;

const runTwiceFormatted = (generator, first, second, files) =>
    JSON.parse(
        execFileSync(process.execPath, ['-e', TWICE, workspaceRoot, generator, first, second, ...files], {
            cwd: workspaceRoot,
            encoding: 'utf-8',
        })
    );

const expectAllAxes = (result, projectFile) => {
    const { tags } = JSON.parse(result.read(projectFile));
    expect(AXES.map(axis => tags.filter(tag => tag.startsWith(axis)).length)).toEqual([1, 1, 1]);
};

describe('@chatic/tools generators on this workspace', () => {
    it('port adds the contract, the registry entry, a contract suite, a recording fake and every host stub', async () => {
        const result = await run(port, { name: 'probeLight' });

        expect(result.created).toEqual(
            expect.arrayContaining([
                'libs/contracts/ports/src/host/probeLight.ts',
                'libs/runtime/core/src/testing/probeLightPortContract.ts',
                'libs/runtime/core/src/testing/hostPorts/probeLight.ts',
                'apps/web/src/config/adapters/probeLight.ts',
                'apps/desktop-web/src/config/adapters/probeLight.ts',
            ])
        );
        expect(result.read('libs/runtime/core/src/api/host/ports.ts')).toContain("'probeLight',");
        expect(result.updated).toEqual(
            expect.arrayContaining([
                'libs/contracts/ports/src/host/ports.ts',
                'libs/host/node/src/hostPorts.ts',
                'apps/web/src/config/webHybrid.ts',
            ])
        );
    });

    it('port adds no module state to runtime core and no name to the facades', async () => {
        const result = await run(port, { name: 'probeLight' });
        const sources = result.tree
            .listChanges()
            .map(change => change.path)
            .filter(file => file.startsWith('libs/runtime/core/src/'));

        expect(findModuleLets(sources, result.read)).toEqual([]);
        for (const file of [
            'libs/runtime/core/src/api/host/hostPorts.ts',
            'libs/runtime/core/src/api/facade.ts',
            'libs/runtime/react/src/facade.ts',
        ]) {
            expect(result.updated).not.toContain(file);
        }
    });

    it('port runs again after prettier reflows the first port', () => {
        const [resolvePorts, names, fixtures] = runTwiceFormatted('port', 'probeLightAndMoreLonger', 'probeShadow', [
            'libs/runtime/core/src/declare/resolvePorts.test.ts',
            'libs/runtime/core/src/api/host/ports.ts',
            'libs/runtime/core/src/api/host/hostPorts.spec.ts',
        ]);

        expect(resolvePorts).toMatch(/'probeLightAndMoreLonger'\s*\|\s*'probeShadow'/);
        expect(names).toMatch(/'probeLightAndMoreLonger',\s*'probeShadow',/);
        expect(fixtures).toMatch(/probeShadow: \{ kind: 'browser' \}/);
        expect(fixtures).not.toContain('probeShadowPort');
    }, 120000);

    it('port refuses a name the facades already export', async () => {
        await expect(run(port, { name: 'report' })).rejects.toThrow(/already a name/);
    });

    it.each([
        ['storage', 'libs/storage/probe-kv'],
        ['host', 'libs/host/probe-kv'],
        ['push', 'libs/push/probe-kv'],
    ])('adapter --family=%s makes a tagged package with a test', async (family, root) => {
        const result = await run(adapter, { name: 'probe-kv', family, platform: 'web' });

        expectAllAxes(result, `${root}/project.json`);
        expect(result.created.some(file => file.startsWith(`${root}/src/`) && file.endsWith('.test.ts'))).toBe(true);
    });

    it('adapter links the runtime family README', async () => {
        const result = await run(adapter, { name: 'probe-rt', family: 'runtime', platform: 'web' });

        expect(result.read('libs/runtime/adapters/probe-rt/README.md')).toContain('(../README.md)');
        expect(
            JSON.parse(result.read('libs/runtime/adapters/probe-rt/tsconfig.lib.json')).compilerOptions.lib
        ).toContain('dom');
    });

    it('adapter refuses db', async () => {
        await expect(run(adapter, { name: 'probe-db', family: 'db', platform: 'web' })).rejects.toThrow(/db/);
    });

    it('runtime-module adds the module to the preset list, its tests and the public surface', async () => {
        const result = await run(runtimeModule, { name: 'probeFeed' });

        expect(result.read('libs/runtime/core/src/engine/modules.ts')).toContain('export const probeFeedModule');
        expect(result.updated).toEqual(
            expect.arrayContaining([
                'libs/runtime/core/src/engine/index.ts',
                'libs/runtime/adapters/node/src/index.ts',
                'libs/runtime/core/docs/declare/modules.md',
            ])
        );
    });

    it('runtime-module runs again after prettier reflows the module lists', () => {
        const [modules, presets] = runTwiceFormatted('runtime-module', 'probeFeedWithLongName', 'probeTail', [
            'libs/runtime/core/src/engine/modules.ts',
            'libs/runtime/core/src/modules/presets.test.ts',
        ]);

        expect(modules).toMatch(/probeFeedWithLongNameModule\(\),\s*probeTailModule\(\)/);
        expect(presets).toMatch(/'probeFeedWithLongName',\s*'probeTail'/);
        expect(`${modules}${presets}`).not.toMatch(/,\s*,/);
    }, 120000);

    it('feature makes a tagged library and a page in both apps', async () => {
        const result = await run(feature, { name: 'probe-usage' });

        expectAllAxes(result, 'libs/features/probe-usage/project.json');
        expect(result.created).toEqual(
            expect.arrayContaining([
                'apps/web/src/app/features/probe-usage/pages/ProbeUsagePage.tsx',
                'apps/desktop-web/src/app/features/probe-usage/pages/ProbeUsagePage.tsx',
                'apps/web/docs/feature/probe-usage/README.md',
            ])
        );
        expect(result.read('apps/web/tsconfig.spec.json')).toContain('libs/features/probe-usage/tsconfig.lib.json');
    });

    it('app declares and starts the runtime in src/config with its env keys', async () => {
        const result = await run(app, { name: 'probe-app' });

        expectAllAxes(result, 'apps/probe-app/project.json');
        expect(result.read('apps/probe-app/src/config/runtime.ts')).toContain('defineRuntime(');
        expect(result.read('apps/probe-app/src/config/env.ts')).toContain("'VITE_ENV',");
    });
});
