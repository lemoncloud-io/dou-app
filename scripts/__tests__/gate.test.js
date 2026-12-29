const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const gate = require('../gate');
const { BASELINE_DIRECTION, CHECKS, RATCHETS } = require('../gate-checks');
const { tryAcquire, holders } = require('../heavy-slot');
const {
    parseArgs,
    decideScope,
    touchedProjects,
    typecheckExclusions,
    buildSteps,
    ciSteps,
    settleLowered,
    LOWERED_BASELINES,
} = require('../gate');

describe('gate scope', () => {
    it('checks every project when there is no base to compare with', () => {
        expect(decideScope({ base: '', changed: ['apps/web/src/a.ts'] })).toEqual(['run-many']);
    });

    it('checks the affected projects when only apps, libs and markdown changed', () => {
        expect(
            decideScope({ base: 'abc', changed: ['apps/web/src/a.ts', 'libs/data/x.ts', 'docs/adr/0001.md'] })
        ).toEqual(['affected', '--base=abc']);
        expect(decideScope({ base: 'abc', changed: [], head: 'HEAD' })).toEqual([
            'affected',
            '--base=abc',
            '--head=HEAD',
        ]);
    });

    it('checks every project when a file outside apps and libs changed', () => {
        expect(decideScope({ base: 'abc', changed: ['apps/web/a.ts', 'eslint.config.mjs'] })).toEqual(['run-many']);
        expect(decideScope({ base: 'abc', changed: ['scripts/gate.js'] })).toEqual(['run-many']);
        expect(decideScope({ base: 'abc', changed: ['tools/eslint-rules/ratchet-baseline.json'] })).toEqual([
            'run-many',
        ]);
    });
});

describe('gate typecheck exclusions', () => {
    it('reads the list verify.yml passes to typecheck', () => {
        expect(typecheckExclusions('run: >\n  npx nx $NX_SCOPE -t typecheck\n  --exclude=a,@b/c\n')).toBe('a,@b/c');
        expect(typecheckExclusions()).toMatch(/^[\w@/,-]+$/);
    });

    it('fails loudly when the workflow no longer has the list', () => {
        expect(() => typecheckExclusions('run: npx nx affected -t typecheck')).toThrow('no `-t typecheck --exclude=`');
    });
});

describe('gate --touched', () => {
    const graph = {
        projects: {
            ports: 'libs/ports',
            core: 'libs/core',
            nested: 'libs/core/nested',
            web: 'apps/web',
            cli: 'apps/cli',
        },
        edges: { ports: [], core: ['ports'], nested: [], web: ['core'], cli: ['nested'] },
    };

    it('picks the projects that hold a changed file, and adds every dependent for typecheck', () => {
        expect(touchedProjects(['libs/ports/src/a.ts', 'tsconfig.base.json'], graph)).toEqual({
            touched: ['ports'],
            withDependents: ['core', 'ports', 'web'],
            outside: ['tsconfig.base.json'],
        });
    });

    it('gives a file to the deepest project around it', () => {
        expect(touchedProjects(['libs/core/nested/a.ts', 'libs/corex/a.ts'], graph)).toMatchObject({
            touched: ['nested'],
            outside: ['libs/corex/a.ts'],
        });
    });

    it('widens typecheck only', () => {
        const steps = buildSteps({
            scope: ['run-many', '--projects=a'],
            typecheckScope: ['run-many', '--projects=a,b'],
            base: 'abc',
            only: ['lint', 'typecheck', 'test'],
        });
        expect(steps.map(step => step.cmd[3])).toEqual(['--projects=a', '--projects=a,b', '--projects=a']);
    });

    it('cannot be combined with --all', () => {
        expect(() => parseArgs(['--touched', '--all'])).toThrow('cannot be used together');
    });
});

describe('the one list of checks', () => {
    const workflow = fs.readFileSync(path.resolve(__dirname, '../../.github/workflows/verify.yml'), 'utf8');
    const names = steps => steps.map(step => step.name);

    it('is what the local gate and the CI checks job both run, under the same names', () => {
        const local = group => names(buildSteps({ scope: ['run-many'], base: 'abc', only: [group] }));
        const judge = path.resolve(__dirname, '../..');
        expect(names(ciSteps({ group: 'checks' }))).toEqual(local('checks'));
        expect([BASELINE_DIRECTION, ...names(ciSteps({ group: 'ratchets', judge, base: 'abc' }))]).toEqual(
            local('ratchets')
        );
        expect(workflow).toContain('run: node scripts/gate.js ci --only checks\n');
        expect(workflow).toContain('run: node scripts/gate.js ci --only ratchets\n');
        expect(workflow).toContain(`- name: ${BASELINE_DIRECTION}\n`);
    });

    it('holds every ratchet scripts/ratchet/modes.json knows', () => {
        const modes = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../ratchet/modes.json'), 'utf8'));
        expect(RATCHETS.map(({ kind }) => kind)).toEqual(Object.keys(modes));
    });

    it('holds every check script, except the ones run by hand', () => {
        const byHand = ['check-undefined-names.js', 'check-web-payment-sdk.js'];
        const listed = CHECKS.flatMap(({ cmd }) => cmd);
        const scripts = fs.readdirSync(path.resolve(__dirname, '..')).filter(name => /^check-.*\.js$/.test(name));
        expect(scripts.filter(name => !listed.includes(`scripts/${name}`))).toEqual(byHand);
        expect(CHECKS.map(({ name }) => name)).toEqual(
            expect.arrayContaining(['script tests', 'desktop bridge contract', 'desktop bridge contract tests'])
        );
    });

    it('still runs a ratchet the judge knows and this tree dropped', () => {
        const judge = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-judge-'));
        try {
            fs.mkdirSync(path.join(judge, 'scripts/ratchet'), { recursive: true });
            fs.writeFileSync(path.join(judge, 'scripts/ratchet/modes.json'), '{"dropped":"enforce"}');
            const last = ciSteps({ group: 'ratchets', judge, say: () => undefined }).at(-1);
            expect(last).toEqual({
                name: 'dropped',
                cmd: ['node', path.join(judge, 'scripts/ratchet.js'), 'check', '--only', 'dropped'],
            });
        } finally {
            fs.rmSync(judge, { recursive: true, force: true });
        }
    });

    it('takes each ratchet from the judge, and from this tree only when the judge does not know it', () => {
        const judge = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-judge-'));
        try {
            fs.mkdirSync(path.join(judge, 'scripts/ratchet'), { recursive: true });
            fs.writeFileSync(path.join(judge, 'scripts/ratchet/modes.json'), '{"source":"enforce"}');
            const notices = [];
            const steps = ciSteps({ group: 'ratchets', judge, base: 'abc', say: line => notices.push(line) });
            expect(steps[0].cmd).toEqual([
                'node',
                path.join(judge, 'scripts/ratchet.js'),
                'check',
                '--only',
                'source',
                '--reference',
                'abc',
            ]);
            steps.slice(1).forEach(step => expect(step.cmd[1]).toBe(path.resolve(__dirname, '../ratchet.js')));
            expect(notices).toHaveLength(steps.length - 1);
            steps.forEach(step => expect(step.cmd).not.toContain('--lower'));
        } finally {
            fs.rmSync(judge, { recursive: true, force: true });
        }
    });

    it('refuses to judge without a judge', () => {
        expect(() => ciSteps({ group: 'ratchets', judge: '' })).toThrow('JUDGE must name');
        expect(() => parseArgs(['ci', '--only', 'lint'])).toThrow('ci runs one group');
        expect(() => parseArgs(['ci'])).toThrow('ci runs one group');
        expect(() => parseArgs(['ci', '--only', 'ratchets', '--base', 'abc'])).toThrow('BASE');
        expect(() => parseArgs(['scope', '--touched'])).toThrow('--touched is for a gate run only');
    });
});

describe('gate steps', () => {
    it('runs the baseline direction check only when there is a base', () => {
        const names = base => buildSteps({ scope: ['run-many'], base, only: ['ratchets'] }).map(step => step.name);
        expect(names('abc')).toContain('baselines only go down');
        expect(names(null)).not.toContain('baselines only go down');
    });

    it('holds every ratchet to the base baseline when there is a base', () => {
        const steps = buildSteps({ scope: ['run-many'], base: 'abc', only: ['ratchets'] });
        const checks = steps.filter(step => step.cmd.includes('check'));
        expect(checks.map(step => step.cmd[4])).toEqual([
            'source',
            'knip',
            'jscpd',
            'testTypecheck',
            'boundaryDisable',
            'platformApi',
            'webDesktopDuplication',
            'runtimeModuleState',
        ]);
        checks.forEach(step => expect(step.cmd.slice(-2)).toEqual(['--reference', 'abc']));
        expect(
            buildSteps({ scope: ['run-many'], base: null, only: ['ratchets'] }).some(step =>
                step.cmd.includes('--reference')
            )
        ).toBe(false);
    });

    it('lets the per-file ratchets lower their baselines and no other', () => {
        const steps = buildSteps({ scope: ['run-many'], base: 'abc', only: ['ratchets'] });
        const lowering = steps.filter(step => step.cmd.includes('--lower')).map(step => step.cmd[4]);
        expect(lowering).toEqual([
            'source',
            'testTypecheck',
            'boundaryDisable',
            'platformApi',
            'webDesktopDuplication',
            'runtimeModuleState',
        ]);
        LOWERED_BASELINES.forEach(file => expect(fs.existsSync(path.resolve(__dirname, '../..', file))).toBe(true));
    });

    it('passes the scope to every nx step', () => {
        const steps = buildSteps({
            scope: ['affected', '--base=abc'],
            base: 'abc',
            only: ['lint', 'typecheck', 'test'],
        });
        expect(steps.map(step => step.cmd.slice(0, 6))).toEqual([
            ['npx', 'nx', 'affected', '--base=abc', '--skip-sync', '-t'],
            ['npx', 'nx', 'affected', '--base=abc', '--skip-sync', '-t'],
            ['npx', 'nx', 'affected', '--base=abc', '--skip-sync', '-t'],
        ]);
        expect(steps.map(step => step.cmd[6])).toEqual(['lint', 'typecheck', 'test']);
        expect(steps[1].cmd[7]).toMatch(/^--exclude=/);
    });

    it('reads its options', () => {
        expect(parseArgs(['--base', 'origin/main', '--only', 'lint,test'])).toMatchObject({
            command: 'run',
            base: 'origin/main',
            only: ['lint', 'test'],
        });
        expect(parseArgs(['scope', '--base', 'abc'])).toMatchObject({ command: 'scope', base: 'abc' });
        expect(() => parseArgs(['--only', 'deploy'])).toThrow('unknown step deploy');
        expect(() => parseArgs(['--base'])).toThrow('--base needs a value');
        expect(() => parseArgs(['--only', '--all'])).toThrow('--only needs a value');
    });
});

describe('gate staging of lowered baselines', () => {
    const FILE = 'scripts/ratchet/source-ratchet-baseline.json';
    const settle = ({ now, cleanBefore = [FILE], hasUnstaged = () => false, stage = () => undefined }) => {
        const said = [];
        const { staged, left } = settleLowered({
            before: { [FILE]: JSON.stringify({ 'a.ts': { comments: 2 }, 'b.ts': { comments: 1 } }) },
            cleanBefore,
            read: () => JSON.stringify(now),
            hasUnstaged,
            stage,
            say: line => said.push(line),
        });
        return { staged, left, said: said.join('\n') };
    };

    it('stages a lowered baseline whose changed entries are all staged', () => {
        const result = settle({ now: { 'a.ts': { comments: 1 }, 'b.ts': { comments: 1 } } });
        expect(result.staged).toEqual([FILE]);
        expect(result.said).toContain('staged it');
    });

    it('leaves an unchanged baseline alone', () => {
        expect(settle({ now: { 'a.ts': { comments: 2 }, 'b.ts': { comments: 1 } } }).staged).toEqual([]);
    });

    it('does not stage a baseline that had edits before the run', () => {
        const result = settle({ now: { 'b.ts': { comments: 1 } }, cleanBefore: [] });
        expect(result.staged).toEqual([]);
        expect(result.said).toContain('already had unstaged edits');
        expect(result.left).toEqual([FILE]);
    });

    it('does not stage when a file behind a changed entry has unstaged changes', () => {
        const result = settle({ now: { 'b.ts': { comments: 1 } }, hasUnstaged: key => key === 'a.ts' });
        expect(result.staged).toEqual([]);
        expect(result.said).toContain('a.ts has unstaged changes');
        expect(result.left).toEqual([FILE]);
    });

    it('reports a failed git add instead of throwing', () => {
        const result = settle({
            now: { 'b.ts': { comments: 1 } },
            stage: () => {
                throw new Error('index.lock exists');
            },
        });
        expect(result.said).toContain('could not stage it (index.lock exists)');
        expect(result.left).toEqual([FILE]);
    });
});

describe('gate slots', () => {
    let dir;
    const env = extra => ({ DOU_GATE_DIR: dir, ...extra });
    const other = { pid: process.ppid, command: 'yarn gate', worktree: '/other', since: '2026-01-01T00:00:00.000Z' };
    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-slots-'));
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    it('holds a slot while the gate runs and frees it after, on failure and on a throw too', async () => {
        const during = [];
        const work = code => () => {
            during.push(holders(dir).map(held => held.pid));
            return code;
        };
        expect(await gate.withGateSlot(work(0), { env: env() })).toBe(0);
        expect(await gate.withGateSlot(work(1), { env: env() })).toBe(1);
        expect(during).toEqual([[process.pid], [process.pid]]);
        const boom = () => {
            throw new Error('boom');
        };
        await expect(gate.withGateSlot(boom, { env: env() })).rejects.toThrow('boom');
        expect(holders(dir)).toEqual([]);
    });

    it('waits for a held slot and runs once it frees up', async () => {
        const slot = tryAcquire({ dir, slots: 1, owner: other });
        const said = [];
        const say = line => {
            said.push(line);
            fs.rmSync(slot, { recursive: true });
        };
        const options = { env: env({ DOU_GATE_SLOTS: '1' }), say, poll: { pollMs: 5 } };
        expect(await gate.withGateSlot(() => 0, options)).toBe(0);
        expect(said).toEqual([expect.stringContaining('gate: all 1 slots busy')]);
    });

    it('gives up with exit 75, checks nothing and names who holds the slots', async () => {
        tryAcquire({ dir, slots: 1, owner: other });
        const said = [];
        const work = jest.fn();
        const code = await gate.withGateSlot(work, {
            env: env({ DOU_GATE_SLOTS: '1', DOU_GATE_WAIT_MIN: '0' }),
            say: line => said.push(line),
        });
        expect(code).toBe(75);
        expect(work).not.toHaveBeenCalled();
        expect(said.join('\n')).toMatch(/^gate: no slot/m);
        expect(said.join('\n')).toContain('/other');
        expect(said.join('\n')).toContain(other.since);
        expect(holders(dir)).toHaveLength(1);
    });

    it.each([{ DOU_GATE_SLOTS: '0' }, { CI: 'true' }])('takes no slot with %j', async extra => {
        const work = () => holders(dir).length;
        expect(await gate.withGateSlot(work, { env: env(extra) })).toBe(0);
        expect(fs.readdirSync(dir)).toEqual([]);
    });

    it('takes no slot for the scope CI asks for, even while every slot is held', () => {
        tryAcquire({ dir, slots: 1, owner: other });
        const result = spawnSync(process.execPath, [path.resolve(__dirname, '../gate.js'), 'scope'], {
            encoding: 'utf8',
            env: { ...process.env, CI: '', DOU_GATE_DIR: dir, DOU_GATE_SLOTS: '1', DOU_GATE_WAIT_MIN: '0' },
        });
        expect([result.status, result.stdout.trim()]).toEqual([0, 'run-many']);
    });

    it('reads its limits and keeps its slots apart from the heavy builds', () => {
        expect(gate.limits({})).toEqual({ slots: 2, waitMin: 20, runMin: null, locked: true });
        expect(gate.limits({ DOU_GATE_RUN_MIN: '25' }).runMin).toBe(25);
        expect(() => gate.limits({ DOU_GATE_SLOTS: 'x' })).toThrow('whole number');
        expect(() => gate.limits({ DOU_GATE_WAIT_MIN: 'x' })).toThrow('DOU_GATE_WAIT_MIN');
        expect(() => gate.limits({ DOU_GATE_RUN_MIN: '0' })).toThrow('DOU_GATE_RUN_MIN');
        expect(path.basename(gate.slotDir({}))).toBe('gate-slots');
    });
});

describe('gate worker caps', () => {
    it('caps nx tasks and test workers', () => {
        expect(gate.childEnv({}).NX_PARALLEL).toBe('2');
        const capped = buildSteps({ scope: ['run-many'], base: null, only: ['checks', 'lint', 'typecheck', 'test'] })
            .filter(step => step.cmd.includes('--maxWorkers=4'))
            .map(step => step.name);
        expect(capped).toEqual(['script tests', 'test']);
    });

    it('keeps an NX_PARALLEL the person set', () => {
        expect(gate.childEnv({ NX_PARALLEL: '6' }).NX_PARALLEL).toBe('6');
    });
});

describe('gate pass fingerprint', () => {
    let root;
    const write = (file, text) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
    };
    const git = (...args) =>
        execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], {
            cwd: root,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        });
    const key = (extra = {}) =>
        gate.fingerprint({ code: gate.snapshot(root), base: 'abc', scope: ['affected', '--base=abc'], ...extra });
    beforeEach(() => {
        root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gate-tree-')));
        git('init', '-q', '-b', 'develop');
        write('.gitignore', 'node_modules\n');
        write('a.ts', 'a\n');
        write('yarn.lock', 'x@1\n');
        write('node_modules/.yarn-integrity', '{}');
        git('add', '.');
        git('commit', '-qm', 'init');
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    it('stays the same when an edit is staged and then committed, and leaves the index alone', () => {
        write('a.ts', 'edited\n');
        const edited = key();
        expect(git('diff', '--cached', '--name-only')).toBe('');
        git('add', 'a.ts');
        expect(key()).toBe(edited);
        git('commit', '-qm', 'edit');
        expect(key()).toBe(edited);
    });

    it.each([
        ['a file', () => write('a.ts', 'b\n')],
        ['a new file', () => write('new.ts', '')],
        ['a deleted file', () => fs.rmSync(path.join(root, 'a.ts'))],
        ['a file mode', () => fs.chmodSync(path.join(root, 'a.ts'), 0o755)],
        ['yarn.lock', () => write('yarn.lock', 'x@2\n')],
        ['the install', () => write('node_modules/.yarn-integrity', '{"a":1}')],
    ])('changes with %s', (_, change) => {
        const before = key();
        change();
        expect(key()).not.toBe(before);
    });

    it('changes when an untracked file becomes tracked, which the tracked-only checks then read', () => {
        write('new.md', 'x\n');
        const untracked = key();
        git('add', 'new.md');
        expect(key()).not.toBe(untracked);
    });

    it('changes with the base, the scope and the Node version', () => {
        const keys = [
            key(),
            key({ base: 'def' }),
            key({ base: null }),
            key({ scope: ['run-many'] }),
            key({ node: 'v0' }),
        ];
        expect(new Set(keys).size).toBe(keys.length);
    });

    it('cannot be taken when git hides a change or the install is unknown', () => {
        git('update-index', '--assume-unchanged', 'a.ts');
        expect(() => gate.snapshot(root)).toThrow('git ignores changes');
        git('update-index', '--no-assume-unchanged', 'a.ts');
        fs.rmSync(path.join(root, 'node_modules'), { recursive: true });
        expect(() => gate.snapshot(root)).toThrow();
    });

    it('tells a file that changed during the run from a baseline the gate lowered', () => {
        const before = gate.snapshot(root);
        write('a.ts', 'b\n');
        const after = gate.snapshot(root);
        expect(gate.sameCode(before, before)).toBe(true);
        expect(gate.sameCode(before, after)).toBe(false);
        expect(gate.sameCode(before, after, ['a.ts'])).toBe(true);
    });

    it('notices a file that was edited and put back during the run', () => {
        const before = gate.snapshot(root);
        const unchanged = key();
        write('a.ts', 'b\n');
        write('a.ts', 'a\n');
        expect(gate.sameCode(before, gate.snapshot(root))).toBe(false);
        expect(key()).toBe(unchanged);
    });

    it('does not take a touched attribute for an edit', () => {
        const before = gate.snapshot(root);
        const file = path.join(root, 'a.ts');
        const changed = fs.statSync(file).ctimeMs;
        fs.chmodSync(file, 0o600);
        fs.chmodSync(file, 0o644);
        expect(fs.statSync(file).ctimeMs).toBeGreaterThan(changed);
        expect(gate.sameCode(before, gate.snapshot(root))).toBe(true);
    });

    it('changes when a deletion is staged', () => {
        fs.rmSync(path.join(root, 'a.ts'));
        const unstaged = key();
        git('add', '-A');
        expect(key()).not.toBe(unstaged);
    });

    it('remembers a pass, and reads a missing or broken record as no pass', () => {
        const dir = path.join(root, 'passes');
        expect(gate.hasPass('k', dir)).toBe(false);
        gate.recordPass('k', dir);
        expect(gate.hasPass('k', dir)).toBe(true);
        expect(gate.hasPass('other', dir)).toBe(false);
        fs.writeFileSync(path.join(dir, 'k.json'), '{"key"');
        expect(gate.hasPass('k', dir)).toBe(false);
        gate.recordPass('later', dir, Date.now() + 15 * 86_400_000);
        expect(fs.readdirSync(dir)).toEqual(['later.json']);
    });
});

describe('gate run, end to end in a stub repository', () => {
    let root;
    const write = (file, text) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
    };
    const git = (...args) =>
        execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], {
            cwd: root,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        });
    const go = (args = [], extra = {}) =>
        spawnSync(process.execPath, [path.join(root, 'scripts/gate.js'), ...args], {
            cwd: root,
            encoding: 'utf8',
            env: {
                ...process.env,
                CI: '',
                PATH: `${path.join(root, 'bin')}:${process.env.PATH}`,
                DOU_GATE_DIR: path.join(root, 'node_modules/slots'),
                DOU_GATE_SLOTS: '1',
                DOU_GATE_WAIT_MIN: '0',
                ...extra,
            },
        });
    beforeEach(() => {
        root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gate-run-')));
        git('init', '-q', '-b', 'develop');
        ['gate.js', 'gate-checks.js', 'heavy-slot.js'].forEach(name =>
            write(`scripts/${name}`, fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8'))
        );
        [
            'check-doc-links',
            'check-doc-korean',
            'check-code-korean',
            'check-internal-paths',
            'check-instructions-size',
            'check-env',
            'ratchet',
        ].forEach(name => write(`scripts/${name}.js`, ''));
        ['check-bridge-contract.mjs', 'check-bridge-contract.test.mjs'].forEach(name =>
            write(`apps/desktop-studio/scripts/${name}`, '')
        );
        write('bin/npx', '#!/bin/sh\neval "$STUB_NPX"\n');
        fs.chmodSync(path.join(root, 'bin/npx'), 0o755);
        write('.github/workflows/verify.yml', '-t typecheck --exclude=a\n');
        write('.gitignore', 'node_modules\n');
        write('apps/a.ts', 'a\n');
        write('node_modules/.yarn-integrity', '{}');
        git('add', '.');
        git('commit', '-qm', 'init');
        git('update-ref', 'refs/remotes/origin/develop', 'HEAD');
    });
    afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

    it('remembers only a full pass, and only for the same code', () => {
        write('apps/a.ts', 'b\n');
        expect(go(['passed']).status).toBe(1);
        expect(go(['--only', 'lint']).status).toBe(0);
        expect(go(['passed']).status).toBe(1);
        expect(go([], { STUB_NPX: 'exit 1' }).status).toBe(1);
        expect(go(['passed']).status).toBe(1);
        expect(go().status).toBe(0);
        expect(go(['passed']).status).toBe(0);
        git('commit', '-qam', 'edit');
        expect(go(['passed']).status).toBe(0);
        write('apps/a.ts', 'c\n');
        expect(go(['passed']).status).toBe(1);
    });

    it('runs its steps on the Node in .nvmrc, so a pass from another shell is found on that version', () => {
        const bin = path.join(root, 'node_modules/nvm/versions/node/v0.0.1/bin');
        write('.nvmrc', 'v0.0.1\n');
        write(
            path.relative(root, path.join(bin, 'node')),
            `#!/bin/sh\n[ "$1" = -v ] && echo v0.0.1 || exec "${process.execPath}" "$@"\n`
        );
        fs.chmodSync(path.join(bin, 'node'), 0o755);
        const nvm = { NVM_DIR: path.join(root, 'node_modules/nvm') };
        const result = go([], { ...nvm, STUB_NPX: 'node -v >> node_modules/seen' });
        expect(result.status).toBe(0);
        expect(result.stderr).toContain('running on Node v0.0.1');
        const seen = fs.readFileSync(path.join(root, 'node_modules/seen'), 'utf8').trim().split('\n');
        expect(new Set(seen)).toEqual(new Set(['v0.0.1']));
        expect(go(['passed'], { NVM_DIR: '/nowhere', PATH: `${bin}:${process.env.PATH}` }).status).toBe(0);
        expect(go(['passed'], nvm).status).toBe(0);
        expect(go(['passed'], { NVM_DIR: '/nowhere' }).status).toBe(1);
    });

    it('still runs, with a warning, when nvm does not have the version in .nvmrc', () => {
        write('.nvmrc', 'v0.0.1\n');
        const result = go(['--only', 'lint'], { NVM_DIR: '/nowhere' });
        expect(result.status).toBe(0);
        expect(result.stderr).toContain('.nvmrc asks for Node 0.0.1');
    });

    it('does not remember a pass when a file changed while it ran', () => {
        const result = go([], { STUB_NPX: 'echo x >> apps/a.ts' });
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('files changed while the gate ran');
        expect(go(['passed']).status).toBe(1);
    });

    it('stops at the run limit with exit 124 and leaves no process behind', () => {
        const result = go(['--only', 'lint'], {
            STUB_NPX: 'sleep 20 & echo $! > node_modules/child; wait',
            DOU_GATE_RUN_MIN: '0.01',
        });
        const child = Number(fs.readFileSync(path.join(root, 'node_modules/child'), 'utf8'));
        expect(() => process.kill(child, 0)).toThrow('ESRCH');
        expect(result.stdout).not.toContain('✗');
        expect(result.status).toBe(124);
        expect(result.stderr).toMatch(/^gate: stopped after 0.01 min/m);
        expect(holders(path.join(root, 'node_modules/slots'))).toEqual([]);
    });

    it('runs every CI check past a failure and names the failed ones in the job summary', () => {
        write('scripts/check-doc-links.js', 'process.exit(1)\n');
        const summary = path.join(root, 'node_modules/summary.md');
        const result = go(['ci', '--only', 'checks'], { STUB_NPX: 'exit 1', GITHUB_STEP_SUMMARY: summary });
        expect(result.status).toBe(1);
        expect(result.stdout).toContain('::error title=doc links::');
        expect(result.stdout).toContain('✓ env files');
        const written = fs.readFileSync(summary, 'utf8');
        expect(written).toMatch(/^### checks: 2 of \d+ failed — doc links, script tests$/m);
        write('scripts/check-doc-links.js', '');
        expect(go(['ci', '--only', 'checks'], { GITHUB_STEP_SUMMARY: summary }).status).toBe(0);
    });

    it('writes into the job summary why the ratchets could not start', () => {
        const summary = path.join(root, 'node_modules/summary.md');
        expect(go(['ci', '--only', 'ratchets'], { JUDGE: '', GITHUB_STEP_SUMMARY: summary }).status).toBe(2);
        expect(fs.readFileSync(summary, 'utf8')).toContain('ratchets: could not run — gate ci: JUDGE must name');
    });

    it('--touched runs nx on the projects around the changed files and is not remembered as a pass', () => {
        write(
            'scripts/hand-kept-lists.js',
            "exports.projectGraph = () => ({ projects: { a: 'apps/a', b: 'apps/b' }, edges: { a: [], b: ['a'] } });\n"
        );
        git('add', '.');
        git('commit', '-qm', 'graph');
        expect(go(['--touched', '--base', 'HEAD', '--only', 'lint']).status).toBe(2);
        write('apps/a/x.ts', 'x\n');
        write('tsconfig.base.json', '{}\n');
        const result = go(['--touched', '--base', 'HEAD'], { STUB_NPX: 'echo "$@" >> node_modules/ran' });
        expect(result.status).toBe(0);
        expect(result.stdout).toContain('in no project, so checked by no nx step: tsconfig.base.json');
        const ran = fs.readFileSync(path.join(root, 'node_modules/ran'), 'utf8');
        expect(ran).toContain('nx run-many --projects=a --skip-sync -t lint');
        expect(ran).toContain('nx run-many --projects=a,b --skip-sync -t typecheck');
        expect(ran).toContain('nx run-many --projects=a --skip-sync -t test');
        expect(go(['passed', '--base', 'HEAD']).status).toBe(1);
    });

    it('checks nothing without a slot', () => {
        const owner = { pid: process.pid, command: 'yarn gate', worktree: '/other', since: 't' };
        tryAcquire({ dir: path.join(root, 'node_modules/slots'), slots: 1, owner });
        const result = go();
        expect(result.status).toBe(75);
        expect(result.stdout).toBe('');
        expect(result.stderr).toContain('/other');
    });
});
