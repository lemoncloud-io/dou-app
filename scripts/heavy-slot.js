#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawn } = require('child_process');

const DEFAULT_SLOTS = 3;
const DEFAULT_WAIT_MIN = 20;
const POLL_MS = 5000;
const REPORT_MS = 30000;

const slotDir = (env = process.env) => env.DOU_HEAVY_DIR || path.join(os.homedir(), '.cache', 'dou-app', 'heavy-slots');

const isAlive = pid => {
    try {
        process.kill(pid, 0);
        return true;
    } catch (error) {
        return error.code === 'EPERM';
    }
};

const readOwner = slot => {
    try {
        return JSON.parse(fs.readFileSync(path.join(slot, 'owner.json'), 'utf8'));
    } catch {
        return null;
    }
};

const tryAcquire = ({ dir, slots, owner, alive = isAlive }) => {
    fs.mkdirSync(dir, { recursive: true });
    for (let n = 1; n <= slots; n += 1) {
        const slot = path.join(dir, `slot-${n}`);
        for (let attempt = 0; attempt < 2; attempt += 1) {
            try {
                fs.mkdirSync(slot);
                fs.writeFileSync(path.join(slot, 'owner.json'), JSON.stringify(owner));
                return slot;
            } catch (error) {
                if (error.code !== 'EEXIST') throw error;
                const held = readOwner(slot);
                if (held && alive(held.pid)) break;
                if (!held) {
                    const age = Date.now() - fs.statSync(slot).mtimeMs;
                    if (age < 10000) break;
                }
                fs.rmSync(slot, { recursive: true, force: true });
            }
        }
    }
    return null;
};

const holders = dir => {
    let names;
    try {
        names = fs.readdirSync(dir).filter(name => name.startsWith('slot-'));
    } catch {
        return [];
    }
    return names.map(name => readOwner(path.join(dir, name))).filter(Boolean);
};

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const acquire = ({ dir, slots, waitMs, owner, log, pollMs = POLL_MS, reportMs = REPORT_MS, now = Date.now }) => {
    const start = now();
    let lastReport = -Infinity;
    for (;;) {
        const slot = tryAcquire({ dir, slots, owner });
        if (slot) return slot;
        const waited = now() - start;
        if (waited >= waitMs) return null;
        if (waited - lastReport >= reportMs) {
            lastReport = waited;
            const busy = holders(dir)
                .map(held => `${held.command} (pid ${held.pid}, ${held.worktree})`)
                .join('; ');
            log(`heavy-slot: all ${slots} slots busy, waiting — ${busy}`);
        }
        sleep(Math.min(pollMs, Math.max(1, waitMs - waited)));
    }
};

const mainCheckoutOf = cwd => {
    try {
        const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
            cwd,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        return path.dirname(fs.realpathSync(common));
    } catch {
        return null;
    }
};

const cargoTargetEnv = ({ cwd, env }) => {
    if (env.CARGO_TARGET_DIR) return {};
    const main = mainCheckoutOf(cwd);
    if (!main) return {};
    return { CARGO_TARGET_DIR: path.join(main, 'apps', 'desktop-studio', 'target') };
};

const parseArgs = argv => {
    const split = argv.indexOf('--');
    if (split < 0 || split === argv.length - 1) {
        throw new Error('Usage: node scripts/heavy-slot.js [--cargo-target] -- <command> [args...]');
    }
    const flags = argv.slice(0, split);
    const unknown = flags.filter(flag => flag !== '--cargo-target');
    if (unknown.length) throw new Error(`unknown argument ${unknown[0]}`);
    return { cargoTarget: flags.includes('--cargo-target'), command: argv[split + 1], args: argv.slice(split + 2) };
};

const settings = env => {
    const slots = env.DOU_HEAVY_SLOTS === undefined ? DEFAULT_SLOTS : Number(env.DOU_HEAVY_SLOTS);
    const waitMin = env.DOU_HEAVY_WAIT_MIN === undefined ? DEFAULT_WAIT_MIN : Number(env.DOU_HEAVY_WAIT_MIN);
    if (!Number.isInteger(slots) || slots < 0) throw new Error('DOU_HEAVY_SLOTS must be a whole number, 0 or more');
    if (!(waitMin >= 0)) throw new Error('DOU_HEAVY_WAIT_MIN must be a number of minutes, 0 or more');
    return { slots, waitMs: waitMin * 60000, locked: slots > 0 && env.CI !== 'true' };
};

const main = ({ argv = process.argv.slice(2), env = process.env, cwd = process.cwd(), log = console.error } = {}) => {
    const options = parseArgs(argv);
    const { slots, waitMs, locked } = settings(env);
    const childEnv = { ...env, ...(options.cargoTarget ? cargoTargetEnv({ cwd, env }) : {}) };
    let slot = null;
    if (locked) {
        const dir = slotDir(env);
        const owner = {
            pid: process.pid,
            command: [options.command, ...options.args].join(' '),
            worktree: cwd,
            since: new Date().toISOString(),
        };
        let timedOut = false;
        try {
            slot = acquire({ dir, slots, waitMs, owner, log });
            timedOut = slot === null;
        } catch (error) {
            log(`heavy-slot: cannot use ${dir} (${error.code || error.message}); running without a slot`);
        }
        if (timedOut) {
            log(`heavy-slot: no slot after ${waitMs / 60000} min; stop another heavy build or raise DOU_HEAVY_SLOTS`);
            return Promise.resolve(75);
        }
    }
    const release = () => {
        if (slot) fs.rmSync(slot, { recursive: true, force: true });
        slot = null;
    };
    return new Promise(resolve => {
        const child = spawn(options.command, options.args, { stdio: 'inherit', env: childEnv, cwd });
        const forward = signal => () => child.kill(signal);
        const onInt = forward('SIGINT');
        const onTerm = forward('SIGTERM');
        process.on('SIGINT', onInt);
        process.on('SIGTERM', onTerm);
        const finish = code => {
            process.off('SIGINT', onInt);
            process.off('SIGTERM', onTerm);
            release();
            resolve(code);
        };
        child.on('error', error => {
            log(`heavy-slot: ${error.message}`);
            finish(127);
        });
        child.on('exit', (code, signal) => finish(signal ? 128 + (os.constants.signals[signal] || 0) : code));
    });
};

if (require.main === module) {
    Promise.resolve()
        .then(() => main())
        .then(
            code => {
                process.exitCode = code;
            },
            error => {
                console.error(error.message);
                process.exitCode = 2;
            }
        );
}

module.exports = { acquire, cargoTargetEnv, holders, main, parseArgs, settings, slotDir, tryAcquire };
