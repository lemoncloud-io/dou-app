const baseline = require('../ratchet/baseline');
const knip = require('../ratchet/knip');
const jscpd = require('../ratchet/jscpd');
const { countFile } = require('../ratchet/source');
const {
    BASELINE_FILE: BOUNDARY_DISABLE_BASELINE,
    findBoundaryDisables,
    countByFile,
    measure: measureBoundaryDisables,
} = require('../ratchet/boundary-disable');
const { parseArgs, readModes } = require('../ratchet');

describe('ratchet baseline', () => {
    it('serializes one sorted entry per line and drops zero counts', () => {
        expect(baseline.serialize({ 'b.ts': { comments: 2, asAny: 0 }, 'a.ts': { comments: 0 }, 'c.ts': 3 })).toBe(
            '{\n    "b.ts": {"comments":2},\n    "c.ts": 3\n}\n'
        );
        expect(baseline.serialize({})).toBe('{}\n');
    });

    it('rejects a leaf that is not a non-negative integer', () => {
        expect(() => baseline.flatten({ 'a.ts': { comments: 1.5 } })).toThrow('not a non-negative integer');
        expect(() => baseline.flatten({ 'a.ts': 'x' })).toThrow('not a non-negative integer');
    });

    it('reports counts above the baseline, treating a missing entry as zero', () => {
        const { over, under } = baseline.compare(
            { 'a.ts': { comments: 3 }, 'new.ts': { asAny: 1 } },
            { 'a.ts': { comments: 2 } }
        );
        expect(over).toEqual([
            { path: ['a.ts', 'comments'], count: 3, allowed: 2 },
            { path: ['new.ts', 'asAny'], count: 1, allowed: 0 },
        ]);
        expect(under).toEqual([]);
    });

    it('reports a baseline left above the count, including a file that no longer exists', () => {
        const { under } = baseline.compare({ 'a.ts': { comments: 1 } }, { 'a.ts': { comments: 2 }, 'gone.ts': 4 });
        expect(under).toEqual([
            { path: ['a.ts', 'comments'], count: 1, allowed: 2 },
            { path: ['gone.ts'], count: 0, allowed: 4 },
        ]);
    });

    it('lowers to the current count and never raises or adds', () => {
        const next = baseline.lower(
            { 'a.ts': { comments: 5, asAny: 2 }, 'b.ts': { comments: 1 } },
            { 'a.ts': { comments: 3, asAny: 9 }, 'c.ts': { comments: 4 } }
        );
        expect(next).toEqual({ 'a.ts': { comments: 3, asAny: 2 } });
    });

    it('accepts a baseline that only went down', () => {
        expect(baseline.increases({ 'a.ts': { comments: 5 }, 'b.ts': 2 }, { 'a.ts': { comments: 4 } })).toEqual([]);
    });

    it('rejects a raised count and a new entry', () => {
        expect(
            baseline.increases({ 'a.ts': { comments: 5 } }, { 'a.ts': { comments: 6 }, 'n.ts': { asAny: 1 } })
        ).toEqual([
            { path: ['a.ts', 'comments'], count: 6, allowed: 5 },
            { path: ['n.ts', 'asAny'], count: 1, allowed: 0 },
        ]);
    });

    it('lets an entry follow a renamed file or folder without growing', () => {
        const renames = new Map([
            ['libs/old/x.ts', 'libs/new/x.ts'],
            ['apps/a', 'apps/b'],
        ]);
        const before = { 'libs/old/x.ts': { comments: 4 }, 'apps/a/y.ts': { useEffect: 2 } };
        expect(
            baseline.increases(before, { 'libs/new/x.ts': { comments: 4 }, 'apps/b/y.ts': { useEffect: 1 } }, renames)
        ).toEqual([]);
        expect(baseline.increases(before, { 'libs/new/x.ts': { comments: 5 } }, renames)).toEqual([
            { path: ['libs/new/x.ts', 'comments'], count: 5, allowed: 4 },
        ]);
    });
});

describe('ratchet reference baseline', () => {
    it('moves entries to renamed paths, keeping the larger count when two meet', () => {
        const renames = new Map([['apps/a', 'apps/b']]);
        expect(
            baseline.followRenames(
                { 'apps/a/x.ts': { comments: 3 }, 'apps/b/x.ts': { comments: 5 }, 'k.ts': 2 },
                renames
            )
        ).toEqual({
            'apps/b/x.ts': { comments: 5 },
            'k.ts': 2,
        });
    });

    it('allows no more than the lower of the reference and the branch baseline', () => {
        const allowed = baseline.lower(
            { 'a.ts': { comments: 5 }, 'b.ts': { comments: 2 } },
            { 'a.ts': { comments: 3 }, 'b.ts': { comments: 9 }, 'c.ts': { comments: 4 } }
        );
        expect(allowed).toEqual({ 'a.ts': { comments: 3 }, 'b.ts': { comments: 2 } });
    });
});

describe('ratchet knip report', () => {
    it('keys every unused file, export, type and duplicate by file', () => {
        const result = knip.fromReport({
            files: ['libs/a/unused.ts'],
            issues: [
                {
                    file: 'apps/web/src/app.tsx',
                    exports: [{ name: 'App' }],
                    types: [{ name: 'Props' }],
                    duplicates: [[{ name: 'default' }, { name: 'App' }]],
                },
            ],
        });
        expect(result).toEqual({
            'libs/a/unused.ts': { file: 1 },
            'apps/web/src/app.tsx': { 'export:App': 1, 'type:Props': 1, 'duplicate:App|default': 1 },
        });
    });
});

describe('ratchet jscpd report', () => {
    it('counts each file’s duplicated lines once even when clones overlap', () => {
        const result = jscpd.fromReport({
            duplicates: [
                { firstFile: { name: 'a.ts', start: 1, end: 10 }, secondFile: { name: 'b.ts', start: 5, end: 14 } },
                { firstFile: { name: 'a.ts', start: 8, end: 12 }, secondFile: { name: 'c.ts', start: 1, end: 5 } },
            ],
        });
        expect(result).toEqual({ 'a.ts': 12, 'b.ts': 10, 'c.ts': 5 });
    });
});

describe('ratchet source counts', () => {
    it('counts comment lines, escape hatches and useEffect from the AST', () => {
        const counts = countFile(
            'apps/web/src/Screen.tsx',
            [
                '// one',
                '/* two',
                '   three */',
                'const url = "http://not-a-comment";',
                '// @ts-expect-error -- deliberate',
                'const a = (x as any) as any;',
                '// eslint-disable-next-line no-console',
                'useEffect(() => {}, []);',
                'const el = <div>{/* four */}</div>;',
            ].join('\n')
        );
        expect(counts).toEqual({
            comments: 4,
            asAny: 2,
            tsIgnore: 0,
            tsExpectError: 1,
            eslintDisableNoReason: 1,
            useEffect: 1,
        });
    });

    it('does not count exempt comments', () => {
        const counts = countFile(
            'libs/mini-app/sdk/src/open.ts',
            [
                '/* SPDX-License-Identifier: Apache-2.0 */',
                '/// <reference types="node" />',
                '/** Opens a mini app. */',
                'export function open() {}',
                '// eslint-disable-next-line no-console -- prints on purpose',
                'console.log(1);',
                '// ratchet-allow asAny -- untyped global',
                'const g = (globalThis as any).x;',
            ].join('\n')
        );
        expect(counts.comments).toBe(0);
        expect(counts.asAny).toBe(0);
    });
});

describe('ratchet module boundary disables', () => {
    const files = {
        'apps/web/src/a.ts': [
            '// eslint-disable-next-line @nx/enforce-module-boundaries -- moves later',
            "import { a } from '@chatic/x';",
            '/* eslint-disable @nx/enforce-module-boundaries, no-console */',
        ].join('\n'),
        'apps/web/src/a.test.ts': '// eslint-disable-next-line @nx/enforce-module-boundaries\n',
        'apps/web/src/b.ts': '// eslint-disable-next-line no-console\n',
        'apps/web/README.md': '`// eslint-disable-next-line @nx/enforce-module-boundaries`\n',
        'scripts/c.js': '// eslint-disable-next-line @nx/enforce-module-boundaries\n',
        'libs/x/node_modules/d.js': '// eslint-disable-next-line @nx/enforce-module-boundaries\n',
    };
    const read = file => files[file];

    it('counts each disable line for the rule in code under apps and libs, tests included', () => {
        expect(countByFile(findBoundaryDisables(Object.keys(files), read))).toEqual({
            'apps/web/src/a.ts': 2,
            'apps/web/src/a.test.ts': 1,
        });
    });

    it('reports the line of each disable', () => {
        expect(findBoundaryDisables(['apps/web/src/a.ts'], read).map(hit => hit.line)).toEqual([1, 3]);
    });

    it('keeps the tree at or under the committed baseline', () => {
        expect(baseline.compare(measureBoundaryDisables(), baseline.read(BOUNDARY_DISABLE_BASELINE)).over).toEqual([]);
    });
});

describe('ratchet modes', () => {
    it('accepts off, observe and enforce for every kind', () => {
        expect(
            readModes(
                '{"source":"enforce","knip":"observe","jscpd":"off","testTypecheck":"enforce","boundaryDisable":"enforce","platformApi":"enforce","webDesktopDuplication":"observe","runtimeModuleState":"enforce"}'
            )
        ).toEqual({
            source: 'enforce',
            knip: 'observe',
            jscpd: 'off',
            testTypecheck: 'enforce',
            boundaryDisable: 'enforce',
            platformApi: 'enforce',
            webDesktopDuplication: 'observe',
            runtimeModuleState: 'enforce',
        });
        expect(() =>
            readModes(
                '{"source":"enforce","knip":"warn","jscpd":"off","testTypecheck":"off","boundaryDisable":"enforce","platformApi":"enforce","webDesktopDuplication":"enforce","runtimeModuleState":"enforce"}'
            )
        ).toThrow('knip must be one of off, observe, enforce');
        expect(() => readModes('{"source":"enforce","knip":"observe"}')).toThrow('jscpd must be one of');
    });

    it('starts the comment and escape hatch ratchet enforced and the tool ratchets observed', () => {
        expect(readModes()).toEqual({
            source: 'enforce',
            knip: 'observe',
            jscpd: 'observe',
            testTypecheck: 'enforce',
            boundaryDisable: 'enforce',
            platformApi: 'enforce',
            webDesktopDuplication: 'enforce',
            runtimeModuleState: 'enforce',
        });
    });
});

describe('ratchet CLI arguments', () => {
    it('reads the command, the kinds and the base', () => {
        expect(parseArgs(['verify-baseline', '--base', 'origin/develop'])).toMatchObject({
            command: 'verify-baseline',
            base: 'origin/develop',
            only: [
                'source',
                'knip',
                'jscpd',
                'testTypecheck',
                'boundaryDisable',
                'platformApi',
                'webDesktopDuplication',
                'runtimeModuleState',
            ],
        });
        expect(parseArgs(['check', '--only', 'source']).only).toEqual(['source']);
    });

    it('refuses an unknown kind or argument', () => {
        expect(() => parseArgs(['check', '--only', 'lint'])).toThrow('unknown kind lint');
        expect(() => parseArgs(['check', '--fast'])).toThrow('unknown argument --fast');
    });
});

describe('ratchet verify-baseline between two commits', () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { execFileSync, spawnSync } = require('child_process');

    const SCRIPT = path.resolve(__dirname, '../ratchet.js');
    const FILE = 'scripts/ratchet/jscpd-ratchet-baseline.json';
    const repos = [];

    const newRepo = () => {
        const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ratchet-steps-'));
        repos.push(repo);
        const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
        git('init', '-q');
        git('config', 'user.email', 'test@example.com');
        git('config', 'user.name', 'test');
        fs.mkdirSync(path.join(repo, 'scripts/ratchet'), { recursive: true });
        fs.writeFileSync(path.join(repo, 'a.ts'), 'export const a = 1;\n'.repeat(20));
        const commit = (entries, moves = []) => {
            for (const [from, to] of moves) git('mv', from, to);
            fs.writeFileSync(path.join(repo, FILE), JSON.stringify(entries));
            git('add', '-A');
            git('commit', '-q', '-m', 'step');
            return git('rev-parse', 'HEAD');
        };
        const verify = (base, head) =>
            spawnSync('node', [SCRIPT, 'verify-baseline', '--base', base, '--head', head], {
                cwd: repo,
                env: { ...process.env, RATCHET_ROOT: repo },
                encoding: 'utf8',
            });
        return { repo, commit, verify };
    };

    afterAll(() => repos.forEach(repo => fs.rmSync(repo, { recursive: true, force: true })));

    it('follows a rename within one step and catches a raise in the next', () => {
        const { commit, verify } = newRepo();
        const first = commit({ 'a.ts': 3 });
        const moved = commit({ 'b.ts': 3 }, [['a.ts', 'b.ts']]);
        const raised = commit({ 'b.ts': 4 });
        expect(verify(first, moved).status).toBe(0);
        const result = verify(moved, raised);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(`was raised in ${moved}..${raised}`);
        expect(result.stderr).toContain('b.ts: 4 (baseline 3)');
    });

    it('reads the baselines from --head, not from the working tree', () => {
        const { repo, commit, verify } = newRepo();
        const before = commit({ 'a.ts': 2 });
        const after = commit({ 'a.ts': 1 });
        fs.writeFileSync(path.join(repo, FILE), JSON.stringify({ 'a.ts': 9 }));
        expect(verify(before, after).status).toBe(0);
    });

    it('runs from the paths verify.yml archives for a parent judge, outside the checkout', () => {
        const workflow = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/verify.yml'), 'utf8');
        const paths = workflow
            .match(/git archive "\$step\^1" ([^|]+)\|/)[1]
            .trim()
            .split(/\s+/);
        const judge = fs.mkdtempSync(path.join(os.tmpdir(), 'ratchet-judge-'));
        repos.push(judge);
        for (const entry of paths) {
            fs.cpSync(path.resolve(__dirname, '../..', entry), path.join(judge, entry), { recursive: true });
        }
        const { repo, commit } = newRepo();
        const before = commit({ 'a.ts': 2 });
        const after = commit({ 'a.ts': 1 });
        const result = spawnSync(
            'node',
            [path.join(judge, 'scripts/ratchet.js'), 'verify-baseline', '--base', before, '--head', after],
            { cwd: repo, env: { ...process.env, RATCHET_ROOT: repo }, encoding: 'utf8' }
        );
        expect(result.stderr).toBe('');
        expect(result.status).toBe(0);
    });

    it('reads --head', () => {
        expect(parseArgs(['verify-baseline', '--base', 'a', '--head', 'b'])).toMatchObject({ base: 'a', head: 'b' });
    });
});

describe('ratchet check --lower', () => {
    const fs = require('fs');
    const os = require('os');
    const path = require('path');
    const { execFileSync, spawnSync } = require('child_process');
    const repos = [];
    afterAll(() => repos.forEach(repo => fs.rmSync(repo, { recursive: true, force: true })));

    const newRepo = () => {
        const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ratchet-lower-'));
        repos.push(repo);
        const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
        git('init', '-q');
        git('config', 'user.email', 'test@example.com');
        git('config', 'user.name', 'test');
        fs.symlinkSync(path.resolve(__dirname, '../../node_modules'), path.join(repo, 'node_modules'));
        fs.mkdirSync(path.join(repo, 'libs/a/src'), { recursive: true });
        fs.mkdirSync(path.join(repo, 'scripts/ratchet'), { recursive: true });
        fs.writeFileSync(path.join(repo, '.gitignore'), 'node_modules\n');
        const file = path.join(repo, 'scripts/ratchet/source-ratchet-baseline.json');
        const run = (...extra) =>
            spawnSync('node', [path.resolve(__dirname, '../ratchet.js'), 'check', '--only', 'source', ...extra], {
                cwd: repo,
                env: { ...process.env, RATCHET_ROOT: repo },
                encoding: 'utf8',
            });
        return { repo, git, file, run };
    };

    it('writes the lowered baseline instead of failing when a count went down', () => {
        const { repo, git, file, run } = newRepo();
        fs.writeFileSync(path.join(repo, 'libs/a/src/x.ts'), '// one\nexport const x = 1;\n');
        fs.writeFileSync(file, JSON.stringify({ 'libs/a/src/x.ts': { comments: 3 } }));
        git('add', '-A');
        expect(run().status).toBe(1);
        const lowered = run('--lower');
        expect(lowered.status).toBe(0);
        expect(lowered.stdout).toContain('libs/a/src/x.ts > comments: 3 → 1');
        expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ 'libs/a/src/x.ts': { comments: 1 } });
        expect(run().status).toBe(0);
    });

    it('passes on the first run after a git mv, moving the entry to the new path', () => {
        const { repo, git, file, run } = newRepo();
        fs.writeFileSync(path.join(repo, 'libs/a/src/x.ts'), '// one\n// two\nexport const x = 1;\n');
        fs.writeFileSync(file, JSON.stringify({ 'libs/a/src/x.ts': { comments: 2 } }));
        git('add', '-A');
        git(
            '-c',
            'commit.gpgsign=false',
            '-c',
            'core.hooksPath=/dev/null',
            'commit',
            '--no-verify',
            '-q',
            '-m',
            'base'
        );
        const base = git('rev-parse', 'HEAD');
        git('mv', 'libs/a/src/x.ts', 'libs/a/src/y.ts');
        const result = run('--lower', '--reference', base);
        expect(result.stderr).toBe('');
        expect(result.status).toBe(0);
        expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ 'libs/a/src/y.ts': { comments: 2 } });
    });

    it('reads --lower', () => {
        expect(parseArgs(['check', '--lower']).lower).toBe(true);
    });
});
