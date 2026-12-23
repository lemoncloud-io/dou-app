const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const setup = require('../worktree-setup');

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

describe('worktree setup — lockfile', () => {
    it('maps every pattern of an entry to its resolved URL', () => {
        const lock = setup.parseLockfile(
            [
                '# yarn lockfile v1',
                '',
                '"@a/b@^1.0.0", "@a/b@^1.1.0":',
                '  version "1.2.0"',
                '  resolved "https://registry.example/@a/b-1.2.0.tgz#abc"',
                '',
                'left-pad@1.3.0:',
                '  version "1.3.0"',
                '  resolved "https://registry.example/left-pad-1.3.0.tgz#def"',
                '  dependencies:',
                '    other "^1"',
            ].join('\n')
        );
        expect([...lock]).toEqual([
            ['@a/b@^1.0.0', 'https://registry.example/@a/b-1.2.0.tgz#abc'],
            ['@a/b@^1.1.0', 'https://registry.example/@a/b-1.2.0.tgz#abc'],
            ['left-pad@1.3.0', 'https://registry.example/left-pad-1.3.0.tgz#def'],
        ]);
    });

    it('reports node_modules installed from another lockfile', () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-lock-'));
        fs.mkdirSync(path.join(root, 'node_modules'));
        fs.writeFileSync(path.join(root, 'yarn.lock'), 'x@^1:\n  resolved "u2"\n');
        expect(setup.nodeModulesDrift(root)).toMatchObject({
            inSync: false,
            reason: expect.stringContaining('no yarn integrity'),
        });
        const integrity = entries =>
            fs.writeFileSync(
                path.join(root, 'node_modules/.yarn-integrity'),
                JSON.stringify({ lockfileEntries: entries })
            );
        integrity({ 'x@^1': 'u1', 'gone@^2': 'u3' });
        expect(setup.nodeModulesDrift(root)).toMatchObject({ inSync: false, sample: ['x@^1', 'gone@^2'] });
        integrity({ 'x@^1': 'u2' });
        expect(setup.nodeModulesDrift(root)).toEqual({ inSync: true });
        fs.rmSync(root, { recursive: true, force: true });
    });
});

describe('worktree setup — local files', () => {
    it('links a linked file, copies a plain one and leaves an existing one alone', () => {
        const root = '/w';
        expect(
            setup.planLocalFile({
                root,
                relative: '.env.dev',
                source: { kind: 'link', target: '/s/.env.dev' },
                existing: null,
            })
        ).toMatchObject({ action: 'link', destination: '/w/.env.dev' });
        expect(
            setup.planLocalFile({
                root,
                relative: 'apps/web/.env.localhost',
                source: { kind: 'copy', source: '/m/x' },
                existing: null,
            })
        ).toMatchObject({ action: 'copy' });
        expect(
            setup.planLocalFile({
                root,
                relative: '.env.dev',
                source: { kind: 'link', target: '/s/.env.dev' },
                existing: { kind: 'link', target: '/s/.env.dev' },
            })
        ).toMatchObject({ action: 'linked already' });
        expect(
            setup.planLocalFile({
                root,
                relative: '.env.dev',
                source: { kind: 'link', target: '/s/.env.dev' },
                existing: { kind: 'file' },
            })
        ).toMatchObject({ action: 'kept (exists)' });
    });

    it('refuses a path that leaves the worktree', () => {
        expect(() =>
            setup.planLocalFile({
                root: '/w',
                relative: '../main/.env',
                source: { kind: 'copy', source: '/m' },
                existing: null,
            })
        ).toThrow('refusing to write outside the worktree');
        expect(setup.isInside('/w', '/w/a')).toBe(true);
        expect(setup.isInside('/w', '/w')).toBe(false);
        expect(setup.isInside('/w', '/other/a')).toBe(false);
    });

    describe('in a real repository with a linked worktree', () => {
        let base;
        let main;
        let worktree;
        let secrets;

        beforeAll(() => {
            base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wt-setup-')));
            main = path.join(base, 'main');
            worktree = path.join(base, 'wt');
            secrets = path.join(base, 'secrets');
            fs.mkdirSync(path.join(main, 'apps/web'), { recursive: true });
            fs.mkdirSync(path.join(main, 'apps/mobile/fastlane'), { recursive: true });
            fs.mkdirSync(secrets);
            fs.writeFileSync(path.join(main, '.gitignore'), '.env\n.env.*\n!.env.example\n');
            fs.writeFileSync(path.join(main, 'apps/web/.env.example'), 'KEY=\n');
            git(main, 'init', '-q', '-b', 'develop');
            git(main, '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'add', '.');
            git(main, '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-qm', 'init');
            fs.writeFileSync(path.join(secrets, 'web.env'), 'SECRET=1\n');
            fs.symlinkSync(path.join(secrets, 'web.env'), path.join(main, 'apps/web/.env'));
            fs.writeFileSync(path.join(main, '.env.localhost'), 'LOCAL=1\n');
            fs.writeFileSync(path.join(main, 'apps/mobile/fastlane/.env'), 'RELEASE=1\n');
            fs.mkdirSync(path.join(main, 'apps/desktop'), { recursive: true });
            fs.writeFileSync(path.join(main, 'apps/desktop/.env.signing'), 'CERT=1\n');
            git(main, 'worktree', 'add', '-q', worktree, '-b', 'feature');
        });

        afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

        it('finds the main checkout from the worktree', () => {
            expect(setup.findMainCheckout(worktree)).toBe(main);
        });

        it('links and copies the env files the way the main checkout has them, and nothing else', () => {
            const plans = setup.setupLocalFiles({ root: worktree, mainCheckout: main, dryRun: false });
            expect(plans.map(plan => [plan.relative, plan.action])).toEqual([
                ['.env.localhost', 'copy'],
                ['apps/web/.env', 'link'],
            ]);
            expect(fs.readlinkSync(path.join(worktree, 'apps/web/.env'))).toBe(path.join(secrets, 'web.env'));
            expect(fs.lstatSync(path.join(worktree, '.env.localhost')).isSymbolicLink()).toBe(false);
            expect(fs.existsSync(path.join(worktree, 'apps/mobile/fastlane/.env'))).toBe(false);
            expect(fs.existsSync(path.join(worktree, 'apps/desktop/.env.signing'))).toBe(false);
        });

        it('changes nothing on a second run', () => {
            fs.writeFileSync(path.join(worktree, '.env.localhost'), 'EDITED=1\n');
            const plans = setup.setupLocalFiles({ root: worktree, mainCheckout: main, dryRun: false });
            expect(plans.map(plan => plan.action)).toEqual(['kept (exists)', 'linked already']);
            expect(fs.readFileSync(path.join(worktree, '.env.localhost'), 'utf8')).toBe('EDITED=1\n');
        });

        it('lists dirty paths whole, even when the first entry is an unstaged change', () => {
            fs.appendFileSync(path.join(worktree, '.gitignore'), '# local\n');
            fs.writeFileSync(path.join(worktree, 'new file.txt'), 'x');
            expect(setup.dirtyFiles(worktree)).toEqual(['.gitignore', 'new file.txt']);
            git(worktree, 'checkout', '--', '.gitignore');
            fs.rmSync(path.join(worktree, 'new file.txt'));
        });

        it('refuses to run in the main checkout', () => {
            const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
            expect(setup.main({ root: main, dryRun: false })).toBe(2);
            expect(error).toHaveBeenCalledWith(expect.stringContaining('this is the main checkout'));
            error.mockRestore();
        });
    });
});

describe('worktree setup — shared footprint', () => {
    let tmp;
    beforeEach(() => {
        tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wt-share-')));
    });
    afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

    it('clones node_modules from the main checkout only when the worktree has none', () => {
        const main = path.join(tmp, 'main');
        const root = path.join(tmp, 'wt');
        fs.mkdirSync(root);
        fs.mkdirSync(main);
        expect(setup.planNodeModulesClone({ root, mainCheckout: main, platform: 'darwin' })).toMatchObject({
            clone: false,
            reason: expect.stringContaining('has no node_modules'),
        });
        fs.mkdirSync(path.join(main, 'node_modules'));
        expect(setup.planNodeModulesClone({ root, mainCheckout: main, platform: 'linux' })).toMatchObject({
            clone: false,
            reason: expect.stringContaining('macOS'),
        });
        expect(setup.planNodeModulesClone({ root, mainCheckout: main, platform: 'darwin' })).toEqual({
            clone: true,
            source: path.join(main, 'node_modules'),
            target: path.join(root, 'node_modules'),
        });
        fs.symlinkSync(path.join(main, 'node_modules'), path.join(root, 'node_modules'));
        expect(setup.planNodeModulesClone({ root, mainCheckout: main, platform: 'darwin' }).clone).toBe(false);
    });

    it('turns the nx daemon off in .env.local and keeps every other line', () => {
        const file = path.join(tmp, '.env.local');
        const plan = setup.planNoDaemon(tmp);
        expect(plan.action).toBe('create');
        setup.applyNoDaemon(plan);
        expect(fs.readFileSync(file, 'utf8')).toBe('NX_DAEMON=false\n');
        expect(setup.planNoDaemon(tmp).action).toContain('already set');

        fs.writeFileSync(file, 'FOO=1');
        const append = setup.planNoDaemon(tmp);
        setup.applyNoDaemon(append);
        expect(fs.readFileSync(file, 'utf8')).toBe('FOO=1\nNX_DAEMON=false\n');

        fs.writeFileSync(file, 'NX_DAEMON=true\n');
        expect(setup.planNoDaemon(tmp).action).toContain('already set');
    });

    it('gives a worktree its own .watchmanconfig, hidden from git, and lists every linked worktree', () => {
        const main = path.join(tmp, 'main');
        const wt = path.join(tmp, 'wt');
        fs.mkdirSync(main);
        const g = (cwd, ...args) =>
            execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd });
        g(main, 'init', '-q', '-b', 'develop');
        fs.writeFileSync(path.join(main, 'a.txt'), 'a\n');
        g(main, 'add', '.');
        g(main, 'commit', '-qm', 'init');
        g(main, 'worktree', 'add', '-q', wt);
        fs.writeFileSync(path.join(main, '.watchmanconfig'), '{"ignore_dirs": [".claude", "x"]}\n');

        expect(setup.linkedWorktrees(main)).toEqual([wt]);
        const plan = setup.planWatchmanConfig({ root: wt, mainCheckout: main });
        expect(plan.action).toBe('create');
        setup.applyWatchmanConfig(plan);
        setup.applyWatchmanConfig(setup.planWatchmanConfig({ root: wt, mainCheckout: main }));
        expect(fs.readFileSync(path.join(wt, '.watchmanconfig'), 'utf8')).toBe('{"ignore_dirs": [".claude", "x"]}\n');
        expect(setup.planWatchmanConfig({ root: wt, mainCheckout: main }).action).toBe('kept');
        expect(execFileSync('git', ['status', '--porcelain'], { cwd: wt, encoding: 'utf8' })).toBe('');
        const exclude = fs.readFileSync(path.join(main, '.git/info/exclude'), 'utf8');
        expect(exclude.split('\n').filter(line => line === '/.watchmanconfig')).toHaveLength(1);
    });

    it('keeps the daemon in the main checkout and never passes that line on to a worktree', () => {
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
        const main = path.join(tmp, 'main');
        const wt = path.join(tmp, 'wt');
        fs.mkdirSync(main);
        fs.mkdirSync(wt);
        const mainFile = path.join(main, '.env.local');
        const file = path.join(wt, '.env.local');

        setup.setupMainDaemon({ mainCheckout: main, dryRun: true });
        expect(fs.existsSync(mainFile)).toBe(false);
        fs.writeFileSync(mainFile, 'FOO=1\n');
        setup.setupMainDaemon({ mainCheckout: main, dryRun: false });
        setup.setupMainDaemon({ mainCheckout: main, dryRun: false });
        expect(fs.readFileSync(mainFile, 'utf8')).toBe('FOO=1\nNX_DAEMON=true\n');

        fs.copyFileSync(mainFile, file);
        setup.dropCopiedDaemonLine(wt, [{ relative: '.env.local', action: 'copy' }]);
        setup.applyNoDaemon(setup.planNoDaemon(wt));
        expect(fs.readFileSync(file, 'utf8')).toBe('FOO=1\nNX_DAEMON=false\n');

        fs.writeFileSync(file, 'NX_DAEMON=true\n');
        setup.dropCopiedDaemonLine(wt, [{ relative: '.env.local', action: 'kept (exists)' }]);
        expect(fs.readFileSync(file, 'utf8')).toBe('NX_DAEMON=true\n');

        fs.writeFileSync(mainFile, 'NX_DAEMON=false\n');
        setup.setupMainDaemon({ mainCheckout: main, dryRun: false });
        expect(fs.readFileSync(mainFile, 'utf8')).toBe('NX_DAEMON=false\n');
        log.mockRestore();
    });

    it('never writes through a linked .env.local', () => {
        const target = path.join(tmp, 'shared.env');
        fs.writeFileSync(target, 'A=1\n');
        fs.symlinkSync(target, path.join(tmp, '.env.local'));
        const plan = setup.planNoDaemon(tmp);
        expect(plan.action).toContain('is a link');
        setup.applyNoDaemon(plan);
        expect(fs.readFileSync(target, 'utf8')).toBe('A=1\n');
    });
});

describe('worktree setup — workspace links', () => {
    let tmp;
    let root;
    const write = (file, text) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
    };
    const pkg = (dir, name, extra = {}) =>
        write(`${dir}/package.json`, JSON.stringify({ name, version: '0.0.1', private: true, ...extra }));
    const workspaces = list => write('package.json', JSON.stringify({ private: true, workspaces: list }));
    beforeEach(() => {
        tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wt-links-')));
        root = path.join(tmp, 'wt');
        workspaces(['apps/*', 'libs/*', 'libs/*/*', 'libs/*/*/*']);
        pkg('apps/web', '@chatic/web');
        pkg('libs/core/auth', '@chatic/auth');
        pkg('libs/plain', '@chatic/plain');
        pkg('libs/core/node_modules/ignored', '@chatic/ignored');
        pkg('libs/core/.cache/hidden', '@chatic/hidden');
        write('libs/draft/package.json', JSON.stringify({ name: '@chatic/draft' }));
        fs.mkdirSync(path.join(root, 'node_modules/@chatic'), { recursive: true });
    });
    afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

    it('finds every named, versioned package the workspace globs reach, outside node_modules and dot folders', () => {
        expect([...setup.listWorkspacePackages(root)]).toEqual([
            ['@chatic/web', 'apps/web'],
            ['@chatic/plain', 'libs/plain'],
            ['@chatic/auth', 'libs/core/auth'],
        ]);
    });

    it('refuses a glob it does not expand and a name declared twice', () => {
        workspaces(['libs/**']);
        expect(() => setup.listWorkspacePackages(root)).toThrow('does not expand');
        workspaces(['apps/*', 'libs/*']);
        pkg('libs/web', '@chatic/web');
        expect(() => setup.listWorkspacePackages(root)).toThrow('declared twice');
    });

    it('links a missing package, repoints a wrong link, drops a broken one and leaves a real folder alone', () => {
        const modules = path.join(root, 'node_modules/@chatic');
        fs.symlinkSync('../../libs/plain', path.join(modules, 'auth'));
        fs.symlinkSync('../../libs/gone', path.join(modules, 'gone'));
        fs.mkdirSync(path.join(modules, 'plain'));

        const { plans } = setup.planWorkspaceLinks(root);
        expect(plans.map(plan => [plan.name, plan.action])).toEqual([
            ['@chatic/web', 'link'],
            ['@chatic/plain', 'conflict'],
            ['@chatic/auth', 'relink'],
            ['@chatic/gone', 'unlink'],
        ]);

        for (const plan of plans) if (plan.action !== 'conflict') setup.applyWorkspaceLink(plan);
        expect(fs.readlinkSync(path.join(modules, 'web'))).toBe('../../apps/web');
        expect(fs.realpathSync(path.join(modules, 'auth'))).toBe(path.join(root, 'libs/core/auth'));
        expect(fs.existsSync(path.join(modules, 'gone'))).toBe(false);
        expect(fs.lstatSync(path.join(modules, 'plain')).isDirectory()).toBe(true);
        expect(setup.planWorkspaceLinks(root).plans.map(plan => plan.action)).toEqual(['conflict']);
    });

    it('checks nothing when node_modules is missing or belongs to another checkout', () => {
        fs.rmSync(path.join(root, 'node_modules'), { recursive: true });
        expect(setup.planWorkspaceLinks(root)).toEqual({ skipped: 'no node_modules' });

        const other = path.join(tmp, 'main/node_modules');
        fs.mkdirSync(path.join(other, '@chatic'), { recursive: true });
        fs.symlinkSync(other, path.join(root, 'node_modules'));
        expect(setup.planWorkspaceLinks(root).skipped).toContain('shared with');
        expect(fs.readdirSync(path.join(other, '@chatic'))).toEqual([]);
    });
});
