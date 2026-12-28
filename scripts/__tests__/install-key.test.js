const fs = require('fs');
const os = require('os');
const path = require('path');

const { installKey, installPaths } = require('../../.github/actions/setup-workspace/install-key');

describe('install key', () => {
    let root;
    const write = (file, content) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), typeof content === 'string' ? content : JSON.stringify(content));
    };
    const ROOT_MANIFEST = { name: 'root', version: '1.0.0', workspaces: ['apps/*', 'libs/*/*', 'tools/generators'] };
    const WEB = { name: 'web', version: '1.0.0', dependencies: { react: '^19.0.0', ports: '*' } };
    const changes = edit => {
        const before = installKey(root);
        edit();
        return installKey(root) !== before;
    };

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'install-key-'));
        write('package.json', ROOT_MANIFEST);
        write('.nvmrc', 'v22\n');
        write('yarn.lock', 'react@^19.0.0\n');
        write('apps/web/package.json', WEB);
        write('libs/contracts/ports/package.json', { name: 'ports', version: '0.1.0' });
        write('tools/generators/package.json', { name: 'generators' });
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    it('stays the same when only app versions, sources and installed files change', () => {
        expect(
            changes(() => {
                write('package.json', { ...ROOT_MANIFEST, version: '1.1.0' });
                write('apps/web/package.json', { ...WEB, version: '2.0.0' });
                write('libs/contracts/ports/package.json', { name: 'ports', version: '0.2.0' });
                write('apps/web/src/main.ts', 'x');
                write('apps/web/node_modules/a/package.json', { name: 'a' });
            })
        ).toBe(false);
    });

    it.each([
        ['yarn.lock', () => write('yarn.lock', 'react@^19.1.0\n')],
        ['.nvmrc', () => write('.nvmrc', 'v24\n')],
        ['a dependency of a workspace', () => write('apps/web/package.json', { ...WEB, dependencies: {} })],
        ['the workspaces list', () => write('package.json', { ...ROOT_MANIFEST, workspaces: ['apps/*'] })],
        ['a new workspace', () => write('libs/contracts/new/package.json', { name: 'new' })],
        ['a moved workspace', () => fs.renameSync(path.join(root, 'apps/web'), path.join(root, 'apps/web2'))],
        ['a root .npmrc', () => write('.npmrc', 'save-exact=true\n')],
        ['a workspace .yarnrc', () => write('apps/web/.yarnrc', 'x\n')],
        ['a patch file', () => write('apps/web/patches/react.patch', 'x\n')],
        ['the install command', () => write('.github/actions/setup-workspace/action.yml', 'yarn install\n')],
        ['a workspace that loses its version', () => write('apps/web/package.json', { ...WEB, version: undefined })],
        ['a prerelease version', () => write('apps/web/package.json', { ...WEB, version: '1.1.0-beta.0' })],
        ['a deeper resolution', () => write('package.json', { ...ROOT_MANIFEST, resolutions: { 'a/b': '1.0.0' } })],
    ])('changes with %s', (_, edit) => {
        expect(changes(edit)).toBe(true);
    });

    it('changes with a file an install script runs', () => {
        write('scripts/setup.js', 'a');
        write('package.json', { ...ROOT_MANIFEST, scripts: { postinstall: 'node scripts/setup.js' } });
        expect(changes(() => write('scripts/setup.js', 'b'))).toBe(true);
    });

    it('counts the version of a workspace another one asks for by range', () => {
        write('apps/web/package.json', { ...WEB, dependencies: { ports: '^0.1.0' } });
        expect(changes(() => write('libs/contracts/ports/package.json', { name: 'ports', version: '1.0.0' }))).toBe(
            true
        );
    });

    it.each(['{apps,libs}/*', 'apps/web*', '!apps/web'])(
        'refuses the workspaces pattern %s it cannot expand',
        pattern => {
            write('package.json', { ...ROOT_MANIFEST, workspaces: [pattern] });
            expect(() => installKey(root)).toThrow(/cannot expand/);
        }
    );

    it('differs by platform, architecture and glibc', () => {
        const keys = [
            installKey(root, { platform: 'linux', arch: 'x64' }),
            installKey(root, { platform: 'linux', arch: 'arm64' }),
            installKey(root, { platform: 'win32', arch: 'x64' }),
            installKey(root, { platform: 'linux', arch: 'x64', glibc: '2.41' }),
        ];
        expect(new Set(keys).size).toBe(4);
    });

    it('caches the node_modules of the root and of every workspace', () => {
        expect(installPaths(root)).toEqual([
            'node_modules',
            'apps/*/node_modules',
            'libs/*/*/node_modules',
            'tools/generators/node_modules',
        ]);
        expect(installPaths(path.resolve(__dirname, '../..'))).toContain('apps/*/node_modules');
    });
});
