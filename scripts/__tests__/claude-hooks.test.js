const fs = require('fs');
const os = require('os');
const path = require('path');

const { isCommit, commitDir, decide, gateEnv, reasonOf } = require('../../.claude/hooks/gate-before-commit.cjs');
const { nodeEnv } = require('../gate');
const { evaluate } = require('../../.claude/hooks/verify-before-stop.cjs');
const { lint, configDirFor } = require('../../.claude/hooks/lint-edited-file.cjs');

const ROOT = path.resolve(__dirname, '../..');

process.env.DOU_HOOK_LOG_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-log-'));
process.env.DOU_HOOK_MODES = path.join(process.env.DOU_HOOK_LOG_DIR, 'modes.json');
fs.writeFileSync(process.env.DOU_HOOK_MODES, '{}');
const lib = require('../../.claude/hooks/lib.cjs');
const { checkKey, handle } = require('../../.claude/hooks/check-escalation.cjs');

const MSG = 'git commit -m "x\n\nVerified-by: gate"';
let sessionNo = 0;
const session = () => `s${(sessionNo += 1)}`;

const repoWith = scripts => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-hook-'));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts }));
    return root;
};

describe('gate-before-commit hook', () => {
    it.each([
        'git commit -m x',
        'git add -A && git commit -m "y"',
        'git -C apps commit --amend',
        'cd x; git commit',
        'git --no-pager commit -m x',
        'git -C "/a b" commit -m x',
        '/usr/bin/git commit -m x',
    ])('recognises %s as a commit', command => expect(isCommit(command)).toBe(true));

    it.each([
        'git status',
        'git log --grep commit',
        'echo "git commits"',
        'git commit-tree abc',
        'gh pr create --title "run git commit hooks"',
        `node -e 'console.log("cd /tmp && git commit -m x")'`,
        'cat <<\\EOF\nx; git commit -m z\nEOF',
        'python3 - <<EOF\nimport os\nos.system("x")\ncd y; git commit -m z\nEOF',
    ])('leaves %s alone', command => expect(isCommit(command)).toBe(false));

    it.each([
        "# don't\ngit commit -m y",
        "echo it\\'s; git commit -m x",
        'cat <<< "x"\ngit commit -m y',
        'echo $((1<<2))\ngit commit -m y',
        "echo 'unclosed\ngit commit -m y",
        'echo $((a<<b))\ngit commit -m y',
    ])('still sees the commit in %s', command => expect(isCommit(command)).toBe(true));

    it('cannot resolve a cd to a variable and ignores a closed subshell', () => {
        expect(commitDir('cd "$WT" && git commit -m x', ROOT)).toBeNull();
        expect(commitDir('git -C "$WT" commit -m x', ROOT)).toBeNull();
        expect(commitDir(`(cd ${os.tmpdir()} && ls); git commit -m x`, ROOT)).toBe(ROOT);
        expect(commitDir('cd apps && cd .. && git commit -m x', ROOT)).toBe(ROOT);
        expect(commitDir(`cd ${ROOT} && cd apps && git commit -m x`, os.tmpdir())).toBe(ROOT);
    });

    it('still sees a commit whose message is a quoted heredoc', () => {
        expect(isCommit(`git commit -m "$(cat <<'EOF'\nfix(x): say "hi"; git commit\nEOF\n)"`)).toBe(true);
        expect(isCommit('git add -A && git commit -F - <<EOF\nfix: y\nEOF')).toBe(true);
    });

    it('gates the tree a leading cd moves to', () => {
        expect(commitDir(`cd ${ROOT}/apps && git commit -m x`, os.tmpdir())).toBe(ROOT);
        expect(commitDir(`cd "${ROOT}" && git -C apps commit -m x`, os.tmpdir())).toBe(ROOT);
    });

    it('gates the tree named by -C, resolved from the hook cwd', () => {
        const resolved = commitDir('git -C web commit -m x', path.join(ROOT, 'apps'));
        expect(resolved).toBe(ROOT);
    });

    it('skips with a message while package.json has no gate script', () => {
        const root = repoWith({});
        const outcome = decide({ session_id: session(), tool_input: { command: MSG } }, root, {
            mode: 'enforce',
            resolveDir: () => root,
            runGate: () => {
                throw new Error('must not run');
            },
        });
        expect(outcome.exit).toBe(0);
        expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain('yarn gate is not defined');
    });

    it('blocks the commit when the gate fails, with the tail of its output', () => {
        const root = repoWith({ gate: 'x' });
        const outcome = decide({ session_id: session(), tool_input: { command: MSG } }, root, {
            mode: 'enforce',
            resolveDir: () => root,
            runGate: () => ({ status: 1, stdout: 'lint: 3 problems\n' }),
        });
        expect(outcome.exit).toBe(2);
        expect(outcome.stderr).toContain('Commit blocked');
        expect(outcome.stderr).toContain('lint: 3 problems');
    });

    it('lets the commit through when the gate passes', () => {
        const root = repoWith({ gate: 'x' });
        const outcome = decide({ session_id: session(), tool_input: { command: MSG } }, root, {
            mode: 'enforce',
            resolveDir: () => root,
            runGate: () => ({ status: 0 }),
        });
        expect(outcome.exit).toBe(0);
    });

    it('names the reason when the gate could not run at all, without blocking', () => {
        const root = repoWith({ gate: 'x' });
        const outcome = decide({ session_id: session(), tool_input: { command: MSG } }, root, {
            mode: 'enforce',
            resolveDir: () => root,
            runGate: () => ({ status: null, error: new Error('spawn yarn ENOENT') }),
        });
        expect(outcome.exit).toBe(0);
        expect(outcome.stdout).toContain('spawn yarn ENOENT');
    });
});

describe('gate modes, trailer and escape hatch', () => {
    const run = (sessionId, command, mode, status = 1, trailerMode = mode) =>
        decide({ session_id: sessionId, tool_input: { command } }, ROOT, {
            mode,
            trailerMode,
            resolveDir: () => repoWith({ gate: 'x' }),
            runGate: () => ({ status, stdout: 'typecheck failed\n' }),
        });

    it('blocks a commit with no Verified-by trailer', () => {
        const outcome = run(session(), 'git commit -m "fix(web): x"', 'enforce', 0);
        expect(outcome.exit).toBe(2);
        expect(outcome.stderr).toContain('Verified-by');
    });

    it('reads the trailer from a message file', () => {
        const root = repoWith({});
        fs.writeFileSync(path.join(root, 'msg.txt'), 'fix(web): x\n\nVerified-by: gate, web-e2e\n');
        const outcome = decide({ session_id: session(), tool_input: { command: 'git commit -F msg.txt' } }, root, {
            mode: 'enforce',
            trailerMode: 'enforce',
            resolveDir: () => root,
            runGate: () => ({ status: 0 }),
        });
        expect(outcome.exit).toBe(0);
    });

    it('only logs in observe mode', () => {
        const id = session();
        const outcome = run(id, MSG, 'observe');
        expect(outcome.exit).toBe(0);
        expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain('would have been blocked');
        const log = fs.readFileSync(path.join(process.env.DOU_HOOK_LOG_DIR, 'gate-before-commit.jsonl'), 'utf8');
        expect(log).toContain(id);
        expect(log).toContain('would-block');
    });

    it('opens the escape hatch after two blocks in a row and logs the reason', () => {
        const id = session();
        expect(run(id, MSG, 'enforce').exit).toBe(2);
        const second = run(id, MSG, 'enforce');
        expect(second.exit).toBe(2);
        expect(second.stderr).toContain('DOU_HOOK_REASON');
        expect(run(id, MSG, 'enforce').exit).toBe(2);
        const third = run(id, `DOU_HOOK_REASON="typecheck flake tracked in the PR" ${MSG}`, 'enforce');
        expect(third.exit).toBe(0);
        const log = fs.readFileSync(path.join(process.env.DOU_HOOK_LOG_DIR, 'gate-before-commit.jsonl'), 'utf8');
        expect(log).toContain('typecheck flake tracked in the PR');
    });

    it('accepts the trailer from a second -m and exempts commits that reuse a message', () => {
        expect(run(session(), 'git commit -m "fix(web): x" -m "Verified-by: gate"', 'enforce', 0).exit).toBe(0);
        expect(run(session(), 'git commit --amend --no-edit', 'enforce', 0).exit).toBe(0);
        expect(run(session(), 'git commit --fixup abc123', 'enforce', 0).exit).toBe(0);
        expect(run(session(), 'git commit -m "x\\nVerified-by:"', 'enforce', 0).exit).toBe(2);
    });

    it('takes the reason only from the env prefix of the commit itself', () => {
        expect(reasonOf('DOU_HOOK_REASON="flaky upstream" git commit -m x')).toBe('flaky upstream');
        expect(reasonOf('DOU_HOOK_REASON=quick git commit -m x')).toBe('quick');
        expect(reasonOf('echo DOU_HOOK_REASON="x"; git commit -m y')).toBeUndefined();
        expect(reasonOf('git commit -m "DOU_HOOK_REASON=\'x\'"')).toBeUndefined();
    });

    it('does not accept a reason before the gate has blocked twice', () => {
        expect(run(session(), `DOU_HOOK_REASON="skip" ${MSG}`, 'enforce').exit).toBe(2);
    });

    it('enforces the gate while the trailer check only observes', () => {
        const missing = run(session(), 'git commit -m "fix(web): x"', 'enforce', 0, 'observe');
        expect(missing.exit).toBe(0);
        expect(JSON.parse(missing.stdout).hookSpecificOutput.additionalContext).toContain('verified-by-trailer');
        const failing = run(session(), 'git commit -m "fix(web): x"', 'enforce', 1, 'observe');
        expect(failing.exit).toBe(2);
        expect(failing.stderr).toContain('typecheck failed');
        expect(failing.stderr).not.toContain('Verified-by');
    });

    it('logs the names of the failed gate steps', () => {
        const id = session();
        decide({ session_id: id, tool_input: { command: MSG } }, ROOT, {
            mode: 'observe',
            trailerMode: 'observe',
            resolveDir: () => repoWith({ gate: 'x' }),
            runGate: () => ({
                status: 1,
                stdout: '… lint\r✓ lint (2.0s)\n… unused code (knip)\r✗ unused code (knip) (3.1s)\n… test\r✗ test (9.0s)\n',
            }),
        });
        const line = fs
            .readFileSync(path.join(process.env.DOU_HOOK_LOG_DIR, 'gate-before-commit.jsonl'), 'utf8')
            .split('\n')
            .find(entry => entry.includes(id));
        expect(JSON.parse(line).detail.steps).toEqual(['unused code (knip)', 'test']);
    });

    const enforceWith = (runGate, command = MSG, root = repoWith({ gate: 'x' })) =>
        decide({ session_id: session(), tool_input: { command } }, root, {
            mode: 'enforce',
            trailerMode: 'observe',
            resolveDir: () => root,
            runGate,
        });

    it.each([
        ['a spawn error', { status: null, error: new Error('spawnSync yarn ETIMEDOUT') }, 'ETIMEDOUT'],
        ['a signal', { status: null, signal: 'SIGKILL' }, 'SIGKILL'],
        ['a gate that ends on a signal', { status: 143, stdout: '✓ lint (1.0s)' }, 'SIGTERM'],
        [
            'a gate killed under yarn',
            {
                status: 1,
                stdout: '✓ lint (1.0s)\ninfo Visit https://yarnpkg.com/en/docs/cli/run for documentation about this command.\n',
                stderr: 'error Command failed with signal "SIGKILL".\n',
            },
            'SIGKILL',
        ],
        ['a usage error', { status: 2, stdout: 'cannot resolve a merge base with origin/develop' }, 'merge base'],
    ])('notes instead of blocking when the gate could not run: %s', (_, result, text) => {
        const outcome = enforceWith(() => result);
        expect(outcome.exit).toBe(0);
        expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain(text);
    });

    it('notes instead of blocking when the install does not match yarn.lock', () => {
        const root = repoWith({ gate: 'x' });
        const outcome = decide({ session_id: session(), tool_input: { command: MSG } }, root, {
            mode: 'enforce',
            trailerMode: 'observe',
            resolveDir: () => root,
            runGate: () => ({ status: 1, stdout: 'TS2305' }),
            isInstallCurrent: () => false,
        });
        expect(outcome.exit).toBe(0);
        expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain('yarn install');
    });

    it('blocks when a step had already failed before the gate was killed', () => {
        const outcome = enforceWith(() => ({ status: 143, stdout: '✗ lint (1.0s)\n… test' }));
        expect(outcome.exit).toBe(2);
        expect(outcome.stderr).toContain('✗ lint');
    });

    it('does not take a killed command inside a failed step for a killed gate', () => {
        const stdout =
            '── script tests ──\nerror Command failed with signal "SIGKILL".\n\ngate: 1 of 14 step(s) failed\n';
        expect(enforceWith(() => ({ status: 1, stdout })).exit).toBe(2);
    });

    it('names worktree:setup when it blocks and a workspace link is missing', () => {
        const root = repoWith({ gate: 'x' });
        fs.writeFileSync(
            path.join(root, 'package.json'),
            JSON.stringify({ scripts: { gate: 'x' }, workspaces: ['libs/*'] })
        );
        fs.mkdirSync(path.join(root, 'libs/a'), { recursive: true });
        fs.writeFileSync(
            path.join(root, 'libs/a/package.json'),
            JSON.stringify({ name: '@chatic/a', version: '0.0.1' })
        );
        fs.mkdirSync(path.join(root, 'node_modules'));
        const outcome = enforceWith(() => ({ status: 1, stdout: '✗ test (1.0s)' }), MSG, root);
        expect(outcome.exit).toBe(2);
        expect(outcome.stderr).toContain('yarn worktree:setup');
    });

    it.each([
        ['blocks when only a workspace was added since the install', { 'x@^1': 'u1' }, 2],
        ['notes when a package differs from yarn.lock', { 'x@^1': 'u0' }, 0],
    ])('%s', (_, lockfileEntries, exit) => {
        const root = repoWith({ gate: 'x' });
        fs.writeFileSync(path.join(root, 'yarn.lock'), 'x@^1:\n  resolved "u1"\n');
        fs.mkdirSync(path.join(root, 'node_modules'));
        fs.writeFileSync(
            path.join(root, 'node_modules/.yarn-integrity'),
            JSON.stringify({ topLevelPatterns: ['@chatic/old@0.0.1'], lockfileEntries })
        );
        expect(enforceWith(() => ({ status: 1, stdout: '✗ test (1.0s)' }), MSG, root).exit).toBe(exit);
    });

    it('notes instead of blocking when typecheck fails on stale build output', () => {
        const outcome = enforceWith(() => ({
            status: 1,
            stdout: "x.ts(1,1): error TS6305: Output file 'dist/out-tsc/a.d.ts' has not been built from source file 'a.ts'.\n",
        }));
        expect(outcome.exit).toBe(0);
        expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain('rm -rf dist/out-tsc');
    });

    it('blocks on exit 2 that is not a missing merge base', () => {
        expect(enforceWith(() => ({ status: 2, stdout: 'no `-t typecheck --exclude=` found' })).exit).toBe(2);
    });

    it('notes, without running the gate, when the commit directory cannot be resolved', () => {
        const outcome = decide({ session_id: session(), tool_input: { command: MSG } }, ROOT, {
            mode: 'enforce',
            trailerMode: 'observe',
            resolveDir: () => null,
            runGate: () => {
                throw new Error('must not run');
            },
        });
        expect(outcome.exit).toBe(0);
        expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain('was not run');
    });

    it('passes on what the gate says it lowered and staged', () => {
        const outcome = enforceWith(() => ({
            status: 0,
            stdout: 'gate: lowered scripts/ratchet/source-ratchet-baseline.json and staged it — commit it with the change\n',
        }));
        expect(outcome.exit).toBe(0);
        expect(JSON.parse(outcome.stdout).hookSpecificOutput.additionalContext).toContain(
            'source-ratchet-baseline.json'
        );
    });

    it('lets a wip commit through a failing gate', () => {
        expect(enforceWith(() => ({ status: 1 }), 'git commit -q --no-verify -m "wip: m3.2"').exit).toBe(0);
        expect(enforceWith(() => ({ status: 1 }), 'git commit -m "fix: wipe the cache"').exit).toBe(2);
        expect(enforceWith(() => ({ status: 1 }), 'git stash push -m "wip"; git commit -m "feat: x"').exit).toBe(2);
        expect(enforceWith(() => ({ status: 1 }), 'grep -m 1 x f && git commit -m "wip: y"').exit).toBe(0);
    });

    it('does not rerun the gate for an override after two blocks', () => {
        const id = session();
        let runs = 0;
        const go = command =>
            decide({ session_id: id, tool_input: { command } }, ROOT, {
                mode: 'enforce',
                trailerMode: 'observe',
                resolveDir: () => repoWith({ gate: 'x' }),
                runGate: () => {
                    runs += 1;
                    return { status: 1 };
                },
            });
        go(MSG);
        go(MSG);
        expect(go(`DOU_HOOK_REASON="flake noted in the PR" ${MSG}`).exit).toBe(0);
        expect(runs).toBe(2);
    });

    describe('slots, limits and passes the gate remembers', () => {
        const NO_SLOT = {
            status: 75,
            stderr: 'gate: no slot after 20 min; nothing was checked.\n  /other (pid 7, since 2026-01-01T00:00:00.000Z)\nTry again once one of them ends.\nerror Command failed with exit code 75.\n',
        };
        const entries = (file, id) => {
            const log = path.join(process.env.DOU_HOOK_LOG_DIR, `${file}.jsonl`);
            if (!fs.existsSync(log)) return [];
            return fs
                .readFileSync(log, 'utf8')
                .split('\n')
                .filter(line => line.includes(`"${id}"`))
                .map(line => JSON.parse(line));
        };
        const commit = (id, result, { command = MSG, hasPassed = () => false } = {}) => {
            const root = repoWith({ gate: 'x' });
            const runGate = jest.fn(() => result);
            const outcome = decide({ session_id: id, tool_input: { command } }, root, {
                mode: 'enforce',
                trailerMode: 'observe',
                resolveDir: () => root,
                runGate,
                hasPassed,
                isInstallCurrent: () => false,
            });
            return { ...outcome, runs: runGate.mock.calls.length };
        };

        it('blocks a commit that got no slot, names the holder and records it apart from a gate failure', () => {
            const id = session();
            const outcome = commit(id, NO_SLOT);
            expect(outcome.exit).toBe(2);
            expect(outcome.stderr).toContain('not a gate failure');
            expect(outcome.stderr).toContain('/other (pid 7, since 2026-01-01T00:00:00.000Z)');
            expect(outcome.stderr).not.toContain('error Command');
            expect(entries('gate-slot', id).map(entry => entry.outcome)).toEqual(['blocked']);
            expect(entries('gate-before-commit', id)).toEqual([]);
        });

        it('opens the escape hatch after two waits without a slot', () => {
            const id = session();
            commit(id, NO_SLOT);
            expect(commit(id, NO_SLOT).stderr).toContain('DOU_HOOK_REASON');
            const third = commit(id, NO_SLOT, { command: `DOU_HOOK_REASON="slots stuck" ${MSG}` });
            expect([third.exit, third.runs]).toEqual([0, 0]);
            expect(entries('gate-slot', id).pop()).toMatchObject({ outcome: 'override', reason: 'slots stuck' });
        });

        it('says so when a slot override follows a gate that failed', () => {
            const id = session();
            const failed = decide({ session_id: id, tool_input: { command: MSG } }, ROOT, {
                mode: 'enforce',
                trailerMode: 'observe',
                resolveDir: () => repoWith({ gate: 'x' }),
                runGate: () => ({ status: 1 }),
            });
            expect(failed.exit).toBe(2);
            commit(id, NO_SLOT);
            commit(id, NO_SLOT);
            const outcome = commit(id, NO_SLOT, { command: `DOU_HOOK_REASON="slots stuck" ${MSG}` });
            expect(outcome.stdout).toContain('did run in this session failed');
            expect(entries('gate-slot', id).pop().detail.gateFailuresOpen).toBe(1);
        });

        it('lets a wip commit through without a slot', () => {
            const id = session();
            expect(commit(id, NO_SLOT, { command: 'git commit -m "wip: x"' }).exit).toBe(0);
            expect(entries('gate-before-commit', id).map(entry => entry.outcome)).toEqual(['wip-passed']);
        });

        it('passes a gate stopped at the run limit with a note, as before', () => {
            const id = session();
            const outcome = commit(id, {
                status: 124,
                stdout: '✗ lint (9.0s)\n■ test (1491.0s)\n',
                stderr: 'gate: stopped after 25 min of running, during test\n',
            });
            expect(outcome.exit).toBe(0);
            expect(outcome.stdout).toContain('Failed before the limit: lint.');
            expect(entries('gate-before-commit', id)).toMatchObject([
                { outcome: 'could-not-run', detail: { why: expect.stringContaining('ETIMEDOUT') } },
            ]);
        });

        it('does not run the gate again on code it already passed on', () => {
            const id = session();
            const outcome = commit(id, { status: 1 }, { hasPassed: () => true });
            expect([outcome.exit, outcome.runs]).toEqual([0, 0]);
            expect(outcome.stdout).toContain('already passed');
            expect(entries('gate-before-commit', id).map(entry => entry.outcome)).toEqual(['reused']);
        });

        it('runs the gate when the checkout cannot say whether it passed', () => {
            expect(commit(session(), { status: 0 }, { hasPassed: undefined }).runs).toBe(1);
        });

        it('waits at most 20 minutes and runs at most 25, inside the hook timeout', () => {
            expect(gateEnv({})).toMatchObject({ DOU_GATE_WAIT_MIN: '20', DOU_GATE_RUN_MIN: '25' });
            expect(gateEnv({ DOU_GATE_WAIT_MIN: '60' }).DOU_GATE_WAIT_MIN).toBe('20');
            expect(gateEnv({ DOU_GATE_WAIT_MIN: '5' }).DOU_GATE_WAIT_MIN).toBe('5');
            const { hooksConfig } = require('../install-claude-hooks.js');
            const [hook] = hooksConfig()
                .PreToolUse.flatMap(group => group.hooks)
                .filter(entry => entry.command.endsWith(' gate-before-commit'));
            expect(hook.timeout).toBe(50 * 60);
        });
    });

    describe('the Node version the gate runs on', () => {
        const current = process.version.slice(1);
        const stubNode = (dir, version) => {
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, 'node'), `#!/bin/sh\necho v${version}\n`, { mode: 0o755 });
            return dir;
        };
        const setup = ({ nvmrc, installed = [], onPath = '18.19.0' }) => {
            const root = repoWith({ gate: 'x' });
            if (nvmrc) fs.writeFileSync(path.join(root, '.nvmrc'), `${nvmrc}\n`);
            const nvm = path.join(root, 'nvm');
            installed.forEach(version => stubNode(path.join(nvm, 'versions/node', `v${version}`, 'bin'), version));
            const env = { NVM_DIR: nvm, PATH: `${stubNode(path.join(root, 'path'), onPath)}:/usr/bin:/bin` };
            return { root, nvm, env };
        };

        it('keeps the environment when the version already matches or none is asked for', () => {
            for (const options of [{ nvmrc: 'v18.19.0' }, { nvmrc: '18' }, {}]) {
                const { root, env } = setup({ ...options, installed: ['18.20.0'] });
                expect(nodeEnv(root, env)).toEqual({ env });
            }
        });

        it('puts the nvm copy first on PATH when the version differs', () => {
            const { root, nvm, env } = setup({ nvmrc: 'v22.15.1', installed: ['22.15.1', '22.23.2'] });
            const bin = path.join(nvm, 'versions/node/v22.15.1/bin');
            expect(nodeEnv(root, env).env.PATH).toBe(`${bin}:${env.PATH}`);
            const home = { HOME: root, PATH: env.PATH };
            fs.renameSync(nvm, path.join(root, '.nvm'));
            expect(nodeEnv(root, home).env.PATH).toContain(path.join(root, '.nvm/versions/node/v22.15.1/bin'));
        });

        it('takes the newest installed release of a partial version', () => {
            const { root, env } = setup({ nvmrc: '22', installed: ['22.9.0', '22.15.1', '20.1.0'] });
            expect(nodeEnv(root, env).env.PATH).toContain('v22.15.1');
        });

        it('says which version is missing instead of falling back to another', () => {
            const { root, env } = setup({ nvmrc: 'v22.15.1', installed: ['22.15.10', '20.1.0'] });
            expect(nodeEnv(root, env)).toEqual({ missing: { wanted: '22.15.1', current: '18.19.0' } });
        });

        const commit = root => {
            const deps = {
                runGate: jest.fn(() => ({ status: 1 })),
                hasPassed: jest.fn(() => false),
                isInstallCurrent: jest.fn(() => true),
            };
            const id = session();
            const outcome = decide({ session_id: id, tool_input: { command: MSG } }, root, {
                mode: 'enforce',
                trailerMode: 'observe',
                resolveDir: () => root,
                ...deps,
            });
            return { ...deps, id, outcome };
        };
        const withNvm = (nvm, work) => {
            const before = process.env.NVM_DIR;
            process.env.NVM_DIR = nvm;
            try {
                return work();
            } finally {
                if (before === undefined) delete process.env.NVM_DIR;
                else process.env.NVM_DIR = before;
            }
        };

        it('hands that environment to the pass check and the gate', () => {
            const { root, nvm } = setup({ nvmrc: '0.0.1', installed: ['0.0.1'] });
            const { runGate, hasPassed } = withNvm(nvm, () => commit(root));
            for (const call of [hasPassed, runGate]) {
                expect(call.mock.calls[0][1].PATH.startsWith(path.join(nvm, 'versions/node/v0.0.1/bin'))).toBe(true);
            }
        });

        it('passes the commit without running anything when the version is missing, and logs both versions', () => {
            const { root, nvm } = setup({ nvmrc: '0.0.1' });
            const { runGate, hasPassed, id, outcome } = withNvm(nvm, () => commit(root));
            expect(outcome.exit).toBe(0);
            expect(outcome.stdout).toContain('nvm install 0.0.1');
            expect(runGate).not.toHaveBeenCalled();
            expect(hasPassed).not.toHaveBeenCalled();
            const line = fs
                .readFileSync(path.join(process.env.DOU_HOOK_LOG_DIR, 'gate-before-commit.jsonl'), 'utf8')
                .split('\n')
                .find(entry => entry.includes(`"${id}"`));
            const { why } = JSON.parse(line).detail;
            expect(why).toContain('Node 0.0.1');
            expect(why).toContain(`Node ${current}`);
            expect(why).not.toContain('node_modules');
        });
    });

    it('ships with the gate enforced and the trailer observed', () => {
        const modes = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/hooks/modes.json'), 'utf8'));
        expect(Object.keys(modes)).toContain('verified-by-trailer');
        expect(lib.modeOf('gate-before-commit', modes)).toBe('enforce');
        expect(lib.modeOf('verified-by-trailer', modes)).toBe('observe');
    });

    it('reads the mode from modes.json and defaults to observe', () => {
        expect(lib.modeOf('gate-before-commit', { 'gate-before-commit': 'enforce' })).toBe('enforce');
        expect(lib.modeOf('unknown-hook', {})).toBe('observe');
        expect(lib.modeOf('x', { x: 'loud' })).toBe('observe');
    });
});

describe('check-escalation hook', () => {
    const failure = (id, command) =>
        handle(
            {
                session_id: id,
                hook_event_name: 'PostToolUseFailure',
                tool_input: { command },
                error: 'Exit code 1\nboom',
            },
            'enforce'
        );

    it('keys checks by command, not by unrelated shell around them', () => {
        expect(checkKey('cd apps && npx nx test web --skip-nx-cache')).toBe('nx test web --skip-nx-cache');
        expect(checkKey('yarn gate')).toBe('yarn gate');
        expect(checkKey('git status')).toBeUndefined();
        expect(checkKey('grep -r "yarn test" .')).toBeUndefined();
        expect(checkKey('git log --grep jest')).toBeUndefined();
        expect(checkKey('yarn lint:fix')).toBeUndefined();
        expect(checkKey('yarn web:test')).toBe('yarn web:test');
    });

    it('hands the failure to the user on the third failure in a row, then blocks the check', () => {
        const id = session();
        expect(failure(id, 'yarn gate').exit).toBe(0);
        expect(failure(id, 'yarn gate').exit).toBe(0);
        const third = failure(id, 'yarn gate');
        expect(third.exit).toBe(2);
        expect(third.stderr).toContain('Hand it to the user');
        const again = handle(
            { session_id: id, hook_event_name: 'PreToolUse', tool_input: { command: 'yarn gate' } },
            'enforce'
        );
        expect(again.exit).toBe(2);
        handle({ session_id: id, hook_event_name: 'UserPromptSubmit' }, 'enforce');
        expect(
            handle({ session_id: id, hook_event_name: 'PreToolUse', tool_input: { command: 'yarn gate' } }, 'enforce')
                .exit
        ).toBe(0);
    });

    it('resets the count when the check passes', () => {
        const id = session();
        failure(id, 'yarn gate');
        failure(id, 'yarn gate');
        handle({ session_id: id, hook_event_name: 'PostToolUse', tool_input: { command: 'yarn gate' } }, 'enforce');
        expect(failure(id, 'yarn gate').exit).toBe(0);
    });

    it('only logs in observe mode', () => {
        const id = session();
        for (let i = 0; i < 3; i += 1) {
            expect(
                handle(
                    { session_id: id, hook_event_name: 'PostToolUseFailure', tool_input: { command: 'yarn gate' } },
                    'observe'
                ).exit
            ).toBe(0);
        }
        const log = fs.readFileSync(path.join(process.env.DOU_HOOK_LOG_DIR, 'check-escalation.jsonl'), 'utf8');
        expect(log).toContain('would-escalate');
    });
});

describe('verify-before-stop hook', () => {
    const prompt = text => ({ type: 'user', message: { content: text } });
    const toolResult = { type: 'user', message: { content: [{ type: 'tool_result', content: 'ok' }] } };
    const use = (name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });
    const edit = file => use('Edit', { file_path: path.join(ROOT, file) });

    it('sends the agent back when source changed this turn with no report', () => {
        const verdict = evaluate([prompt('do it'), edit('libs/data/src/x.ts'), toolResult], ROOT);
        expect(verdict.decision).toBe('block');
        expect(verdict.reason).toContain('libs/data/src/x.ts');
        expect(verdict.reason).toContain('dou-verify');
    });

    it('passes once a verification report was written or published', () => {
        const entries = [
            prompt('do it'),
            edit('apps/web/src/a.tsx'),
            use('Artifact', { file_path: '/s/verify-report-a.html' }),
        ];
        expect(evaluate(entries, ROOT)).toBeNull();
    });

    it('counts source written through the shell', () => {
        const entries = [prompt('go'), use('Bash', { command: "sed -i '' 's/a/b/' libs/core/sync/src/queue.ts" })];
        expect(evaluate(entries, ROOT).reason).toContain('libs/core/sync/src/queue.ts');
        expect(evaluate([prompt('go'), use('Bash', { command: 'cat libs/core/sync/src/queue.ts' })], ROOT)).toBeNull();
    });

    it('recognises an edit in a worktree below the project directory', () => {
        const file = path.join(ROOT, '.claude/worktrees/other/apps/web/src/a.ts');
        expect(evaluate([prompt('go'), use('Write', { file_path: file })], ROOT).decision).toBe('block');
    });

    it('ignores docs and edits from earlier turns', () => {
        expect(evaluate([prompt('a'), edit('apps/web/README.md')], ROOT)).toBeNull();
        expect(evaluate([prompt('a'), edit('libs/data/src/x.ts'), prompt('now explain')], ROOT)).toBeNull();
    });
});

describe('lint-edited-file hook', () => {
    it('lints only source files inside the project', () => {
        expect(lint({ tool_input: { file_path: path.join(ROOT, 'AGENTS.md') } }, ROOT)).toBeNull();
        expect(lint({ tool_input: { file_path: '/elsewhere/x.ts' } }, ROOT)).toBeNull();
    });

    it('runs eslint from the nearest directory with its own config', () => {
        expect(configDirFor(path.join(ROOT, 'apps/mobile/src/App.tsx'), ROOT)).toBe(path.join(ROOT, 'apps/mobile'));
        expect(configDirFor(path.join(ROOT, 'apps/web/src/main.tsx'), ROOT)).toBe(ROOT);
    });
});

describe('studio-not-browser-pane hook', () => {
    const { spawnSync } = require('child_process');
    const { evaluate, localPort, launchConfigs } = require('../../.claude/hooks/studio-not-browser-pane.cjs');
    const HOOK = path.join(ROOT, '.claude/hooks/studio-not-browser-pane.cjs');
    const REPO = '/r';
    const WEB = 'export PATH=x; cd /r/.claude/worktrees/w/apps/web && exec ../../node_modules/.bin/vite --port 5411';
    const deps = (overrides = {}) => ({
        mainCheckout: REPO,
        configs: () => [
            { name: 'web-overlay', runtimeExecutable: '/bin/sh', runtimeArgs: ['-c', WEB] },
            {
                name: 'web',
                runtimeExecutable: '/bin/sh',
                runtimeArgs: ['-c', 'cd /r && exec npx nx serve web --port 5003'],
            },
            {
                name: 'web-only',
                runtimeExecutable: '/bin/sh',
                runtimeArgs: ['-c', 'cd /r && exec yarn local --mode web'],
            },
            { name: 'shell', runtimeExecutable: '/bin/sh', runtimeArgs: ['-c', 'cd /r && exec yarn local'] },
            {
                name: 'admin',
                runtimeExecutable: '/bin/sh',
                runtimeArgs: ['-c', 'cd apps/admin && exec npx vite --port 5001'],
            },
            {
                name: 'other-repo',
                runtimeExecutable: '/bin/sh',
                runtimeArgs: ['-c', 'cd /other/apps/web && exec npx vite'],
            },
        ],
        listener: port =>
            ({
                5411: {
                    command: 'node vite --port 5411\n/r/.claude/worktrees/w/apps/web',
                    cwd: '/r/.claude/worktrees/w/apps/web',
                },
                5001: { command: 'node vite\n/r/apps/admin', cwd: '/r/apps/admin' },
                5500: { command: 'node vite\n/other/apps/web', cwd: '/other/apps/web' },
            })[port] ?? { command: '', cwd: null },
        hosts: () => new Set(['192.168.0.7']),
        sameRepo: dir => typeof dir === 'string' && (dir === REPO || dir.startsWith(`${REPO}/`)),
        studio: () => 'DoU Studio.app',
        ...overrides,
    });
    const call = (tool_name, tool_input) => ({ tool_name, tool_input });
    const batch = actions => call('mcp__Claude_Browser__browser_batch', { actions });

    it.each([
        ['a launch config that serves apps/web', call('mcp__Claude_Browser__preview_start', { name: 'web-overlay' })],
        ['nx serve web', call('mcp__Claude_Browser__preview_start', { name: 'web' })],
        ['the shell-less web of yarn local', call('mcp__Claude_Browser__preview_start', { name: 'web-only' })],
        [
            'a localhost url whose server runs in apps/web',
            call('mcp__Claude_Browser__navigate', { url: 'http://localhost:5411/' }),
        ],
        ['a bare host:port', call('mcp__Claude_Browser__preview_start', { url: 'localhost:5411' })],
        ['another loopback address', call('mcp__Claude_Browser__navigate', { url: 'http://127.0.0.2:5411/' })],
        ['the LAN address', call('mcp__Claude_Browser__navigate', { url: 'http://192.168.0.7:5411/' })],
        ['the Chrome extension', call('mcp__claude-in-chrome__navigate', { url: 'http://127.0.0.1:5411/rooms' })],
        [
            'a navigate inside a batch',
            batch([
                { name: 'computer', input: {} },
                { name: 'navigate', input: { url: 'http://localhost:5411' } },
            ]),
        ],
    ])('sends %s to DoU Studio', (_, input) => {
        expect(evaluate(input, deps())?.reason).toMatch(
            /the installed DoU Studio\.app.*do not build Studio.*runtime-check\.md.*override/s
        );
    });

    it.each([
        ['another app of the repo', call('mcp__Claude_Browser__preview_start', { name: 'admin' })],
        ['the virtual shell', call('mcp__Claude_Browser__preview_start', { name: 'shell' })],
        ['another repo by config', call('mcp__Claude_Browser__preview_start', { name: 'other-repo' })],
        ['another repo by url', call('mcp__Claude_Browser__navigate', { url: 'http://localhost:5500/' })],
        ['an unknown config', call('mcp__Claude_Browser__preview_start', { name: 'nope' })],
        ['a public site', call('mcp__Claude_Browser__navigate', { url: 'https://example.com/' })],
        ['a local server outside apps/web', call('mcp__Claude_Browser__navigate', { url: 'http://localhost:5001/' })],
        ['history navigation', call('mcp__Claude_Browser__navigate', { url: 'back' })],
        ['a batch without navigation', batch([{ name: 'computer', input: { action: 'screenshot' } }])],
        ['a read of the page', call('mcp__Claude_Browser__read_page', { url: 'http://localhost:5411/' })],
    ])('leaves %s alone', (_, input) => {
        expect(evaluate(input, deps())).toBeNull();
    });

    it('lets the browser through when no Studio is installed', () => {
        const input = call('mcp__Claude_Browser__preview_start', { name: 'web-overlay' });
        expect(evaluate(input, deps({ studio: () => null }))).toBeNull();
    });

    it('reads only local hosts as local', () => {
        expect(localPort('http://localhost:5003')).toBe(5003);
        expect(localPort('http://app.localhost:5003/x')).toBe(5003);
        expect(localPort('https://example.com:5003')).toBeNull();
        expect(localPort('file:///tmp/x.html')).toBeNull();
        expect(localPort('back')).toBeNull();
    });

    it('merges launch files and survives malformed ones', () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-'));
        const write = (name, body) => {
            fs.writeFileSync(path.join(dir, name), body);
            return path.join(dir, name);
        };
        const files = [
            write('main.json', JSON.stringify({ configurations: [{ name: 'web' }, null] })),
            write('worktree.json', JSON.stringify({ configurations: { a: 1 } })),
            write('broken.json', '{'),
            path.join(dir, 'missing.json'),
        ];
        expect(launchConfigs(files).map(entry => entry.name)).toEqual(['web']);
    });

    it('denies through the CLI, then lets the third call in a row through as a logged override', () => {
        const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-hook-'));
        spawnSync('git', ['init', '-q', repo]);
        fs.mkdirSync(path.join(repo, 'apps', 'web'), { recursive: true });
        fs.mkdirSync(path.join(repo, '.claude'));
        const serve = `cd ${repo}/apps/web && exec vite --port 5411`;
        fs.writeFileSync(
            path.join(repo, '.claude', 'launch.json'),
            JSON.stringify({
                configurations: [{ name: 'web', runtimeExecutable: '/bin/sh', runtimeArgs: ['-c', serve] }],
            })
        );
        const apps = fs.mkdtempSync(path.join(os.tmpdir(), 'apps-'));
        fs.mkdirSync(path.join(apps, 'DoU Studio Dev.app'));
        fs.mkdirSync(path.join(apps, 'DoU Studio.app'));
        const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-log-'));
        const modes = path.join(logDir, 'modes.json');
        fs.writeFileSync(modes, JSON.stringify({ 'studio-not-browser-pane': 'enforce' }));
        const run = () =>
            spawnSync(process.execPath, [HOOK], {
                input: JSON.stringify({
                    session_id: 'cli',
                    cwd: repo,
                    ...call('mcp__Claude_Browser__preview_start', { name: 'web' }),
                }),
                encoding: 'utf8',
                env: {
                    ...process.env,
                    CLAUDE_PROJECT_DIR: repo,
                    DOU_STUDIO_APPS_DIR: apps,
                    DOU_HOOK_LOG_DIR: logDir,
                    DOU_HOOK_MODES: modes,
                },
            });
        const first = run();
        expect(first.status).toBe(0);
        expect(JSON.parse(first.stdout).hookSpecificOutput).toMatchObject({
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
        });
        const reason = JSON.parse(first.stdout).hookSpecificOutput.permissionDecisionReason;
        expect(reason).toContain('the installed DoU Studio.app');
        expect(reason).toContain('do not build Studio');
        expect(run().stdout).toContain('"deny"');
        expect(run().stdout).toBe('');
        expect(fs.readFileSync(path.join(logDir, 'studio-not-browser-pane.jsonl'), 'utf8')).toContain('"override"');

        fs.rmSync(path.join(apps, 'DoU Studio.app'), { recursive: true });
        fs.rmSync(path.join(apps, 'DoU Studio Dev.app'), { recursive: true });
        expect(run().stdout).toBe('');
    });

    it('exits quietly on input it cannot read', () => {
        const result = spawnSync(process.execPath, [HOOK], { input: 'not json', encoding: 'utf8' });
        expect(result.status).toBe(0);
        expect(result.stdout).toBe('');
    });

    it('ships enforced', () => {
        const modes = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/hooks/modes.json'), 'utf8'));
        expect(modes['studio-not-browser-pane']).toBe('enforce');
    });
});

describe('hook commands in settings.json', () => {
    const { spawnSync } = require('child_process');
    const { hooksConfig, install } = require('../install-claude-hooks.js');
    const settings = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude/settings.json'), 'utf8'));
    const commandsFor = name =>
        Object.values(settings.hooks)
            .flat()
            .flatMap(group => group.hooks.map(hook => hook.command))
            .filter(command => command.endsWith(` ${name}`));

    const runCommand = (command, input, env = {}) => {
        const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'config-root-'));
        return spawnSync('sh', ['-c', command], {
            cwd: elsewhere,
            input: JSON.stringify(input),
            encoding: 'utf8',
            env: { ...process.env, CLAUDE_PROJECT_DIR: elsewhere, ...env },
        });
    };

    it('is generated from install-claude-hooks.js', () => {
        expect(settings.hooks).toEqual(hooksConfig());
    });

    it("runs the session checkout's hook when the project directory is another checkout", () => {
        const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-log-'));
        const id = session();
        const input = {
            cwd: path.join(ROOT, 'apps'),
            session_id: id,
            hook_event_name: 'PostToolUseFailure',
            tool_input: { command: 'yarn gate' },
        };
        const [command] = commandsFor('check-escalation');
        const result = runCommand(command, input, { DOU_HOOK_LOG_DIR: logDir });
        expect(result.status).toBe(0);
        expect(JSON.parse(fs.readFileSync(path.join(logDir, `state-${id}.json`), 'utf8')).failures).toEqual({
            'yarn gate': 1,
        });
    });

    it('passes a blocking exit code and stderr through', () => {
        const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-log-'));
        const modes = path.join(logDir, 'modes.json');
        fs.writeFileSync(modes, JSON.stringify({ 'check-escalation': 'enforce' }));
        const input = { cwd: ROOT, session_id: session(), hook_event_name: 'PostToolUseFailure' };
        const [command] = commandsFor('check-escalation');
        let result;
        for (let i = 0; i < 3; i += 1) {
            result = runCommand(
                command,
                { ...input, tool_input: { command: 'yarn gate' } },
                { DOU_HOOK_LOG_DIR: logDir, DOU_HOOK_MODES: modes }
            );
        }
        expect(result.status).toBe(2);
        expect(result.stderr).toContain('Hand it to the user');
    });

    it('does nothing outside a checkout that has the hook', () => {
        const [command] = commandsFor('verify-before-stop');
        const result = runCommand(command, { cwd: os.tmpdir(), session_id: session() });
        expect(result.status).toBe(0);
        expect(result.stdout + result.stderr).toBe('');
    });

    it('installs into a local settings file, keeping what is there, once', () => {
        const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'local-settings-')), 'settings.local.json');
        fs.writeFileSync(target, JSON.stringify({ permissions: { allow: ['Bash(ls)'] } }));
        expect(install(target)).toBe('installed');
        expect(install(target)).toBe('unchanged');
        const written = JSON.parse(fs.readFileSync(target, 'utf8'));
        expect(written.permissions).toEqual({
            allow: ['Bash(ls)'],
            deny: settings.permissions.deny,
            ask: settings.permissions.ask,
        });
        expect(written.hooks).toEqual(settings.hooks);
    });

    it("adds the shared deny and ask rules beside a developer's own, without duplicates", () => {
        const target = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'local-settings-')), 'settings.local.json');
        const [shared] = settings.permissions.deny;
        fs.writeFileSync(
            target,
            JSON.stringify({ hooks: settings.hooks, permissions: { deny: ['Read(~/.ssh/**)', shared] } })
        );
        expect(install(target)).toBe('updated');
        const { deny } = JSON.parse(fs.readFileSync(target, 'utf8')).permissions;
        expect(deny[0]).toBe('Read(~/.ssh/**)');
        expect(deny).toEqual([...new Set(['Read(~/.ssh/**)', ...settings.permissions.deny])]);
    });

    it('denies the irreversible git commands and asks before force pushes, merges and deploys', () => {
        const { deny, ask } = settings.permissions;
        expect(deny).toEqual(
            expect.arrayContaining(['Bash(git reset --hard*)', 'Bash(git stash drop*)', 'Read(**/.env)'])
        );
        expect(ask).toEqual(
            expect.arrayContaining(['Bash(git push --force*)', 'Bash(gh pr merge*)', 'Bash(yarn *:deploy:*)'])
        );
        expect(deny).not.toContain('Read(**/.env.example)');
    });
});

describe('worktree-session-start hook', () => {
    const { execFileSync } = require('child_process');
    const { tune } = require('../../.claude/hooks/worktree-session-start.cjs');

    const repoWithWorktree = () => {
        const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'session-start-')));
        const main = path.join(tmp, 'main');
        const wt = path.join(tmp, 'wt');
        fs.mkdirSync(path.join(main, 'scripts'), { recursive: true });
        fs.copyFileSync(path.join(ROOT, 'scripts/worktree-setup.js'), path.join(main, 'scripts/worktree-setup.js'));
        fs.writeFileSync(path.join(main, '.gitignore'), '.env.local\n');
        const g = (cwd, ...args) =>
            execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...args], { cwd });
        g(main, 'init', '-q', '-b', 'develop');
        g(main, 'add', '.');
        g(main, 'commit', '-qm', 'init');
        g(main, 'worktree', 'add', '-q', wt);
        return { main, wt };
    };

    it('turns the Nx daemon off and adds .watchmanconfig in a worktree that skipped setup, once', () => {
        const { wt } = repoWithWorktree();
        const stopped = [];
        const first = tune(wt, { stopDaemon: root => stopped.push(root) });
        expect(first.changed).toEqual(['NX_DAEMON=false in .env.local', '.watchmanconfig']);
        expect(fs.readFileSync(path.join(wt, '.env.local'), 'utf8')).toBe('NX_DAEMON=false\n');
        expect(stopped).toEqual([wt]);
        expect(execFileSync('git', ['status', '--porcelain'], { cwd: wt, encoding: 'utf8' })).toBe('');

        const second = tune(wt, { stopDaemon: root => stopped.push(root) });
        expect(second.changed).toEqual([]);
        expect(stopped).toHaveLength(1);
    });

    it('keeps an NX_DAEMON line that is already there', () => {
        const { wt } = repoWithWorktree();
        fs.writeFileSync(path.join(wt, '.env.local'), 'NX_DAEMON=true\n');
        expect(tune(wt, { stopDaemon: () => undefined }).changed).toEqual(['.watchmanconfig']);
        expect(fs.readFileSync(path.join(wt, '.env.local'), 'utf8')).toBe('NX_DAEMON=true\n');
    });

    it('leaves the main checkout alone', () => {
        const { main } = repoWithWorktree();
        expect(tune(main, { stopDaemon: () => undefined })).toEqual({ linked: false, changed: [] });
        expect(fs.existsSync(path.join(main, '.env.local'))).toBe(false);
    });

    it('prints context and exits 0 when run as the hook', () => {
        const { wt } = repoWithWorktree();
        fs.writeFileSync(path.join(wt, '.env.local'), 'NX_DAEMON=false\n');
        const out = execFileSync(process.execPath, [path.join(ROOT, '.claude/hooks/worktree-session-start.cjs')], {
            input: JSON.stringify({ cwd: wt, session_id: 's' }),
            env: { ...process.env, CLAUDE_PROJECT_DIR: wt },
            encoding: 'utf8',
        });
        expect(JSON.parse(out).hookSpecificOutput).toMatchObject({ hookEventName: 'SessionStart' });
        expect(out).toContain('.watchmanconfig');
    });
});
