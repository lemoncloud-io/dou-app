#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, spawnSync, execFileSync } = require('child_process');

const { acquire, holders } = require('./heavy-slot');

const ROOT = path.resolve(__dirname, '..');
const VERIFY_WORKFLOW = path.join(ROOT, '.github/workflows/verify.yml');
const DEFAULT_BASE = 'origin/develop';

const USAGE = `Usage:
  yarn gate [--base <ref>] [--all] [--only checks,ratchets,lint,typecheck,test]
  node scripts/gate.js scope --base <sha>     # prints the nx scope CI uses
  node scripts/gate.js passed [--base <ref>]  # exits 0 when a full gate already passed on this exact code`;

const STEP_GROUPS = ['checks', 'ratchets', 'lint', 'typecheck', 'test'];

const DEFAULT_SLOTS = 2;
const DEFAULT_WAIT_MIN = 20;
const NX_PARALLEL = '2';
const MAX_WORKERS = '--maxWorkers=4';
const EXIT_NO_SLOT = 75;
const EXIT_TIMED_OUT = 124;
const KILL_GRACE_MS = 10_000;
const PASS_DAYS = 14;

const LOWERED_KINDS = {
    source: 'source',
    testTypecheck: 'test-typecheck',
    boundaryDisable: 'boundary-disable',
    platformApi: 'platform-api',
    webDesktopDuplication: 'web-desktop-duplication',
    runtimeModuleState: 'runtime-module-state',
};
const LOWERED_BASELINES = Object.values(LOWERED_KINDS).map(name => `scripts/ratchet/${name}-ratchet-baseline.json`);

const parseArgs = argv => {
    const options = { command: 'run', base: null, all: false, only: STEP_GROUPS };
    const rest = [...argv];
    if (['scope', 'passed'].includes(rest[0])) options.command = rest.shift();
    const value = i => {
        if (!rest[i + 1] || rest[i + 1].startsWith('--')) throw new Error(`${rest[i]} needs a value\n${USAGE}`);
        return rest[i + 1];
    };
    for (let i = 0; i < rest.length; i++) {
        if (rest[i] === '--base') options.base = value(i++);
        else if (rest[i] === '--all') options.all = true;
        else if (rest[i] === '--only') options.only = value(i++).split(',').filter(Boolean);
        else throw new Error(`unknown argument ${rest[i]}\n${USAGE}`);
    }
    for (const group of options.only)
        if (!STEP_GROUPS.includes(group)) throw new Error(`unknown step ${group}\n${USAGE}`);
    return options;
};

const OUTSIDE_PROJECTS = /^(?!(apps|libs)\/)(?!.*\.md$)/;

const decideScope = ({ base, changed, head }) => {
    if (!base) return ['run-many'];
    if (changed.some(file => OUTSIDE_PROJECTS.test(file))) return ['run-many'];
    return ['affected', `--base=${base}`, ...(head ? [`--head=${head}`] : [])];
};

const typecheckExclusions = (workflow = fs.readFileSync(VERIFY_WORKFLOW, 'utf8')) => {
    const match = workflow.match(/-t typecheck\s+--exclude=(\S+)/);
    if (!match) throw new Error('scripts/gate.js: no `-t typecheck --exclude=` found in .github/workflows/verify.yml');
    return match[1];
};

const git = args => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

const changedSince = (base, { worktree }) => {
    const range = worktree ? [base] : [`${base}...HEAD`];
    const tracked = git(['diff', '--name-only', '--no-renames', ...range])
        .split('\n')
        .filter(Boolean);
    const untracked = worktree ? git(['ls-files', '--others', '--exclude-standard']).split('\n').filter(Boolean) : [];
    return [...new Set([...tracked, ...untracked])];
};

const resolveBase = ref => {
    try {
        return git(['merge-base', ref, 'HEAD']).trim();
    } catch {
        throw new Error(`cannot resolve a merge base with ${ref}; run \`git fetch origin develop\` or pass --base`);
    }
};

const childEnv = (env = process.env) => ({
    ...env,
    NX_DAEMON: 'false',
    NX_PARALLEL: env.NX_PARALLEL || NX_PARALLEL,
    NODE_AUTH_TOKEN: env.NODE_AUTH_TOKEN || 'unused',
    FORCE_COLOR: env.FORCE_COLOR || '0',
});

const limits = env => {
    const read = (name, fallback) => (env[name] === undefined || env[name] === '' ? fallback : Number(env[name]));
    const slots = read('DOU_GATE_SLOTS', DEFAULT_SLOTS);
    const waitMin = read('DOU_GATE_WAIT_MIN', DEFAULT_WAIT_MIN);
    const runMin = read('DOU_GATE_RUN_MIN', null);
    if (!Number.isInteger(slots) || slots < 0) throw new Error('DOU_GATE_SLOTS must be a whole number, 0 or more');
    if (!(waitMin >= 0)) throw new Error('DOU_GATE_WAIT_MIN must be a number of minutes, 0 or more');
    if (runMin !== null && !(runMin > 0)) throw new Error('DOU_GATE_RUN_MIN must be a number of minutes above 0');
    return { slots, waitMin, runMin, locked: slots > 0 && env.CI !== 'true' };
};

const slotDir = env => env.DOU_GATE_DIR || path.join(os.homedir(), '.cache', 'dou-app', 'gate-slots');

const releaseSlot = slot => {
    try {
        const { pid } = JSON.parse(fs.readFileSync(path.join(slot, 'owner.json'), 'utf8'));
        if (pid === process.pid) fs.rmSync(slot, { recursive: true, force: true });
    } catch {
        return;
    }
};

const withGateSlot = async (
    work,
    { env = process.env, command = 'yarn gate', worktree = ROOT, say = console.error, poll } = {}
) => {
    const { slots, waitMin, locked } = limits(env);
    if (!locked) return work();
    const dir = slotDir(env);
    const owner = { pid: process.pid, command, worktree, since: new Date().toISOString() };
    let slot;
    try {
        const log = line => say(line.replace(/^heavy-slot:/, 'gate:'));
        slot = acquire({ dir, slots, waitMs: waitMin * 60000, owner, log, ...poll });
    } catch (error) {
        say(`gate: cannot use ${dir} (${error.code || error.message}); running without a slot`);
        return work();
    }
    if (!slot) {
        const busy = holders(dir).map(held => `  ${held.worktree} (pid ${held.pid}, since ${held.since})`);
        say(
            [
                `gate: no slot after ${waitMin} min; nothing was checked. ${slots} gate(s) may run at once on this machine (DOU_GATE_SLOTS). Held by:`,
                ...busy,
                'Try again once one of them ends.',
            ].join('\n')
        );
        return EXIT_NO_SLOT;
    }
    try {
        return await work();
    } finally {
        releaseSlot(slot);
    }
};

const nodeOnPath = (env = process.env) => (spawnSync('node', ['-v'], { env, encoding: 'utf8' }).stdout ?? '').trim();

const readVersionFile = root => {
    try {
        return fs.readFileSync(path.join(root, '.nvmrc'), 'utf8').trim().replace(/^v/, '');
    } catch {
        return '';
    }
};

const isVersion = (wanted, version) => version === wanted || version.startsWith(`${wanted}.`);

const nvmNode = (wanted, env) => {
    const versions = path.join(env.NVM_DIR || path.join(env.HOME || '', '.nvm'), 'versions', 'node');
    let names;
    try {
        names = fs.readdirSync(versions);
    } catch {
        return null;
    }
    const [newest] = names
        .filter(
            name => isVersion(wanted, name.replace(/^v/, '')) && fs.existsSync(path.join(versions, name, 'bin', 'node'))
        )
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    return newest ? path.join(versions, newest, 'bin') : null;
};

const nodeEnv = (root, env = process.env) => {
    const wanted = readVersionFile(root);
    if (!wanted) return { env };
    const current = nodeOnPath(env).replace(/^v/, '');
    if (isVersion(wanted, current)) return { env };
    const bin = nvmNode(wanted, env);
    if (bin) return { env: { ...env, PATH: `${bin}${path.delimiter}${env.PATH ?? ''}` } };
    return { missing: { wanted, current: current || 'none' } };
};

const useRepositoryNode = ({ root = ROOT, env = process.env, say = console.error } = {}) => {
    const { env: chosen, missing } = nodeEnv(root, env);
    if (missing) {
        say(
            `gate: .nvmrc asks for Node ${missing.wanted}, which nvm does not have; running on Node ${missing.current}. The commit hook will not reuse this pass.`
        );
        return;
    }
    if (chosen.PATH === env.PATH) return;
    env.PATH = chosen.PATH;
    say(`gate: running on Node ${nodeOnPath(env)}, the version in .nvmrc`);
};

const sha256 = text => crypto.createHash('sha256').update(text).digest('hex');

const snapshot = (root = ROOT) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dou-gate-tree-'));
    try {
        const read = (args, env = {}) =>
            execFileSync('git', args, {
                cwd: root,
                encoding: 'utf8',
                maxBuffer: 256 * 1024 * 1024,
                stdio: ['ignore', 'pipe', 'ignore'],
                env: { ...process.env, ...env },
            });
        const gitPath = name => read(['rev-parse', '--path-format=absolute', '--git-path', name]).trim();
        if (/^(?:[a-z]|S) /m.test(read(['ls-files', '-v']))) throw new Error('git ignores changes to a tracked file');
        const tracked = read(['ls-files', '-z']);
        const index = path.join(tmp, 'index');
        const { atimeMs, mtimeMs } = fs.statSync(gitPath('index'));
        fs.copyFileSync(gitPath('index'), index);
        fs.utimesSync(index, Math.floor(atimeMs / 1000), Math.floor(mtimeMs / 1000));
        fs.mkdirSync(path.join(tmp, 'objects'));
        const scratch = {
            GIT_INDEX_FILE: index,
            GIT_OBJECT_DIRECTORY: path.join(tmp, 'objects'),
            GIT_ALTERNATE_OBJECT_DIRECTORIES: gitPath('objects'),
        };
        read(['add', '-A', '--', '.'], scratch);
        const files = new Map(
            read(['ls-files', '-s', '-z'], scratch)
                .split('\0')
                .filter(Boolean)
                .map(entry => [entry.slice(entry.indexOf('\t') + 1), entry.slice(0, entry.indexOf('\t'))])
        );
        if ([...files.values()].some(entry => entry.startsWith('160000'))) throw new Error('a nested repository');
        const install = sha256(fs.readFileSync(path.join(root, 'node_modules', '.yarn-integrity')));
        const changedAt = new Map([...files.keys()].map(file => [file, fs.lstatSync(path.join(root, file)).mtimeMs]));
        return { files, changedAt, tracked, install };
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
};

const orNull = read => {
    try {
        return read();
    } catch {
        return null;
    }
};

const sameCode = (before, after, except = []) =>
    before.tracked === after.tracked &&
    before.install === after.install &&
    [...new Set([...before.files.keys(), ...after.files.keys()])].every(
        file =>
            except.includes(file) ||
            (before.files.get(file) === after.files.get(file) &&
                before.changedAt.get(file) === after.changedAt.get(file))
    );

const fingerprint = ({ code, base, scope, node = nodeOnPath() }) => {
    if (!node) throw new Error('no Node version');
    return sha256(
        JSON.stringify([
            [...code.files].map(([file, entry]) => `${entry}\t${file}`).sort(),
            code.tracked,
            code.install,
            base,
            scope,
            node,
            process.platform,
            process.arch,
        ])
    );
};

const passDir = (root = ROOT) =>
    path.join(
        execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
            cwd: root,
            encoding: 'utf8',
        }).trim(),
        'dou-gate'
    );

const recordPass = (key, dir = passDir(), now = Date.now()) => {
    fs.mkdirSync(dir, { recursive: true });
    for (const name of fs.readdirSync(dir)) {
        const file = path.join(dir, name);
        const stat = fs.statSync(file, { throwIfNoEntry: false });
        if (stat && now - stat.mtimeMs > PASS_DAYS * 86_400_000) fs.rmSync(file, { force: true });
    }
    fs.writeFileSync(path.join(dir, `${key}.json`), JSON.stringify({ key, at: new Date(now).toISOString() }));
};

const hasPass = (key, dir = passDir()) =>
    orNull(() => JSON.parse(fs.readFileSync(path.join(dir, `${key}.json`), 'utf8')).key) === key;

const buildSteps = ({ scope, base, only }) => {
    const nx = ['npx', 'nx', ...scope, '--skip-sync'];
    const steps = [
        { group: 'checks', name: 'doc links', cmd: ['node', 'scripts/check-doc-links.js'] },
        { group: 'checks', name: 'doc language', cmd: ['node', 'scripts/check-doc-korean.js'] },
        { group: 'checks', name: 'code comment language', cmd: ['node', 'scripts/check-code-korean.js'] },
        { group: 'checks', name: 'internal paths', cmd: ['node', 'scripts/check-internal-paths.js'] },
        { group: 'checks', name: 'instruction size', cmd: ['node', 'scripts/check-instructions-size.js'] },
        { group: 'checks', name: 'env files', cmd: ['node', 'scripts/check-env.js'] },
        {
            group: 'checks',
            name: 'script tests',
            cmd: ['npx', 'jest', '--config', 'scripts/jest.config.js', '--no-watchman', MAX_WORKERS],
        },
        ...(base
            ? [
                  {
                      group: 'ratchets',
                      name: 'baselines only go down',
                      cmd: ['node', 'scripts/ratchet.js', 'verify-baseline', '--base', base],
                  },
              ]
            : []),
        ...[
            ['source', 'comments · escape hatches · useEffect'],
            ['knip', 'unused code (knip)'],
            ['jscpd', 'copy-paste (jscpd)'],
            ['testTypecheck', 'test files outside every typecheck'],
            ['boundaryDisable', 'module boundary eslint-disable lines'],
            ['platformApi', 'platform API calls in app feature code'],
            ['webDesktopDuplication', 'web ↔ desktop-web copy-paste (jscpd)'],
            ['runtimeModuleState', 'module-level let in runtime core'],
        ].map(([kind, name]) => ({
            group: 'ratchets',
            name,
            cmd: [
                'node',
                'scripts/ratchet.js',
                'check',
                '--only',
                kind,
                ...(LOWERED_KINDS[kind] ? ['--lower'] : []),
                ...(base ? ['--reference', base] : []),
            ],
        })),
        { group: 'lint', name: 'lint', cmd: [...nx, '-t', 'lint'] },
        {
            group: 'typecheck',
            name: 'typecheck (tsc -b)',
            cmd: [...nx, '-t', 'typecheck', `--exclude=${typecheckExclusions()}`],
        },
        { group: 'test', name: 'test', cmd: [...nx, '-t', 'test', MAX_WORKERS] },
    ];
    return steps.filter(step => only.includes(step.group));
};

const signalGroup = (pid, signal) => {
    try {
        process.kill(-pid, signal);
        return true;
    } catch (error) {
        return error.code === 'EPERM';
    }
};

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

const stopGroup = async (pid, graceMs = KILL_GRACE_MS) => {
    const killAt = Date.now() + graceMs;
    signalGroup(pid, 'SIGTERM');
    while (signalGroup(pid, 0) && Date.now() < killAt) await delay(50);
    signalGroup(pid, 'SIGKILL');
};

const execute = ({ cmd, output, timeout }) =>
    new Promise(resolve => {
        const limited = timeout !== undefined;
        const child = spawn(cmd[0], cmd.slice(1), {
            cwd: ROOT,
            env: childEnv(),
            stdio: ['ignore', output, output],
            detached: limited,
        });
        const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
        const quit = signal => {
            signalGroup(child.pid, signal);
            process.exit(128 + os.constants.signals[signal]);
        };
        let stopping = null;
        const timer = limited && setTimeout(() => (stopping = stopGroup(child.pid)), timeout);
        if (limited) signals.forEach(signal => process.on(signal, quit));
        const finish = async result => {
            clearTimeout(timer);
            await stopping;
            signals.forEach(signal => process.off(signal, quit));
            resolve({ ...result, timedOut: stopping !== null });
        };
        child.on('error', error => finish({ status: null, failure: `could not run: ${error.message}` }));
        child.on('exit', (status, signal) => finish({ status, failure: signal ? `killed by ${signal}` : '' }));
    });

const runStep = async (step, logDir, index, timeout) => {
    const log = path.join(logDir, `${String(index).padStart(2, '0')}-${step.name.replace(/\W+/g, '-')}.log`);
    const started = Date.now();
    fs.writeFileSync(log, `$ ${step.cmd.join(' ')}\n`);
    const output = fs.openSync(log, 'a');
    const { status, failure, timedOut } = await execute({ cmd: step.cmd, output, timeout });
    fs.closeSync(output);
    if (failure) fs.appendFileSync(log, `\n${failure}\n`);
    return { ...step, ok: status === 0 && !timedOut, timedOut, seconds: (Date.now() - started) / 1000, log };
};

const untouched = file => {
    try {
        git(['diff', '--quiet', '--', file]);
        return true;
    } catch {
        return false;
    }
};

const unstaged = target => {
    try {
        git(['diff', '--quiet', '--', target]);
        return git(['ls-files', '--others', '--exclude-standard', '--', target]).trim() !== '';
    } catch {
        return true;
    }
};

const readText = file => {
    try {
        return fs.readFileSync(path.join(ROOT, file), 'utf8');
    } catch {
        return null;
    }
};

const changedKeys = (before, after) => {
    const parse = text => (text ? JSON.parse(text) : {});
    const a = parse(before);
    const b = parse(after);
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
        key => JSON.stringify(a[key]) !== JSON.stringify(b[key])
    );
};

const settleLowered = ({
    before,
    cleanBefore,
    read = readText,
    hasUnstaged = unstaged,
    stage = files => git(['add', '--', ...files]),
    say = console.log,
}) => {
    const staged = [];
    const left = [];
    for (const file of Object.keys(before)) {
        const now = read(file);
        if (now === before[file]) continue;
        if (!cleanBefore.includes(file)) {
            say(`gate: lowered ${file}; not staged because it already had unstaged edits`);
            left.push(file);
            continue;
        }
        const pending = changedKeys(before[file], now).filter(hasUnstaged);
        if (pending.length) {
            say(`gate: lowered ${file}; not staged because ${pending.join(', ')} has unstaged changes`);
            left.push(file);
            continue;
        }
        try {
            stage([file]);
            staged.push(file);
            say(`gate: lowered ${file} and staged it — commit it with the change`);
        } catch (error) {
            say(`gate: lowered ${file} but could not stage it (${error.message.split('\n')[0]})`);
            left.push(file);
        }
    }
    return { staged, left };
};

const tail = (file, lines = 40) => fs.readFileSync(file, 'utf8').trimEnd().split('\n').slice(-lines).join('\n');

const planRun = options => {
    const base = options.all ? null : resolveBase(options.base || DEFAULT_BASE);
    return { base, scope: decideScope({ base, changed: base ? changedSince(base, { worktree: true }) : [] }) };
};

const rememberPass = ({ before, settled, base, scope }) => {
    const after = orNull(snapshot);
    if (!before || !after) return console.log('gate: this pass is not remembered; the code could not be fingerprinted');
    const lowered = LOWERED_BASELINES.filter(file => readText(file) === settled[file]);
    if (!sameCode(before, after, lowered)) {
        return console.log('gate: this pass is not remembered; files changed while the gate ran');
    }
    try {
        recordPass(fingerprint({ code: after, base, scope }));
    } catch (error) {
        console.log(`gate: this pass is not remembered (${error.code || error.message})`);
    }
};

const run = async (options, env = process.env) => {
    const { runMin } = limits(env);
    const deadline = runMin === null ? null : Date.now() + runMin * 60000;
    const complete = STEP_GROUPS.every(group => options.only.includes(group));
    const before = complete ? orNull(snapshot) : null;
    const { base, scope } = planRun(options);
    const steps = buildSteps({ scope, base, only: options.only });
    const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dou-gate-'));
    const cleanBaselines = LOWERED_BASELINES.filter(untouched);
    const readBaselines = () => Object.fromEntries(LOWERED_BASELINES.map(file => [file, readText(file)]));
    const baselinesBefore = readBaselines();
    let settled = baselinesBefore;
    console.log(
        `gate: ${base ? `against ${options.base || DEFAULT_BASE} (${base.slice(0, 9)})` : 'every project'}, nx ${scope[0]}`
    );
    const results = [];
    for (const [index, step] of steps.entries()) {
        process.stdout.write(`… ${step.name}`);
        const result = await runStep(
            step,
            logDir,
            index,
            deadline === null ? undefined : Math.max(1, deadline - Date.now())
        );
        results.push(result);
        const mark = result.timedOut ? '■' : result.ok ? '✓' : '✗';
        process.stdout.write(`\r${mark} ${step.name} (${result.seconds.toFixed(1)}s)\n`);
        if (result.timedOut) {
            console.error(`\ngate: stopped after ${runMin} min of running, during ${step.name}; logs in ${logDir}`);
            return EXIT_TIMED_OUT;
        }
        if (step.group === 'ratchets' && steps[index + 1]?.group !== 'ratchets') {
            const { left } = settleLowered({ before: baselinesBefore, cleanBefore: cleanBaselines });
            settled = readBaselines();
            if (left.length) {
                const log = path.join(logDir, 'lowered-baselines.log');
                fs.writeFileSync(
                    log,
                    `Lowered but not staged: ${left.join(', ')}.\nStage them with the files they count, in a command of its own before \`git commit\` (the commit hook runs the gate before any \`git add\` in the same command), then run the gate again.\n`
                );
                results.push({ name: 'lowered baselines staged', ok: false, seconds: 0, log });
            }
        }
    }
    const failed = results.filter(result => !result.ok);
    for (const result of failed) console.error(`\n── ${result.name} ── ${result.log}\n${tail(result.log)}`);
    console.log(
        `\ngate: ${failed.length ? `${failed.length} of ${results.length} step(s) failed` : `all ${results.length} steps passed`}; logs in ${logDir}`
    );
    if (complete && !failed.length) rememberPass({ before, settled, base, scope });
    return failed.length ? 1 : 0;
};

const passed = options => {
    const code = orNull(snapshot);
    return code && hasPass(fingerprint({ code, ...planRun(options) })) ? 0 : 1;
};

const scope = options => {
    const base = options.base || '';
    const changed = base ? changedSince(base, { worktree: false }) : [];
    console.log(decideScope({ base, changed, head: base ? 'HEAD' : null }).join(' '));
    return 0;
};

const main = async () => {
    const options = parseArgs(process.argv.slice(2));
    if (options.command === 'scope') return scope(options);
    useRepositoryNode({ say: options.command === 'run' ? console.error : () => undefined });
    if (options.command === 'passed') return passed(options);
    return withGateSlot(() => run(options), { command: ['yarn gate', ...process.argv.slice(2)].join(' ') });
};

if (require.main === module) {
    main().then(
        code => {
            process.exitCode = code;
        },
        error => {
            console.error(error.message);
            process.exitCode = 2;
        }
    );
}

module.exports = {
    parseArgs,
    decideScope,
    typecheckExclusions,
    buildSteps,
    childEnv,
    limits,
    slotDir,
    withGateSlot,
    snapshot,
    sameCode,
    nodeEnv,
    fingerprint,
    recordPass,
    hasPass,
    settleLowered,
    LOWERED_BASELINES,
};
