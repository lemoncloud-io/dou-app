#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const { parseWorktreeList, abbreviateHome } = require('./footprint');

const ROOT = path.resolve(__dirname, '..');
const STALE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const git = (cwd, args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

const tryGit = (cwd, args) => {
    try {
        return git(cwd, args);
    } catch {
        return null;
    }
};

const findMainCheckout = root => {
    const common = path.resolve(root, git(root, ['rev-parse', '--git-common-dir']));
    return path.dirname(fs.realpathSync(common));
};

const judge = wt => {
    if (wt.main) return { remove: false, reason: 'main checkout' };
    if (!wt.exists) return { remove: false, reason: 'folder is gone; git worktree prune clears it' };
    if (wt.dirty) {
        return { remove: false, reason: `uncommitted changes (${wt.dirty} file${wt.dirty === 1 ? '' : 's'})` };
    }
    if (wt.linkedFrom.length) {
        return { remove: false, reason: `node_modules of ${wt.linkedFrom.join(', ')} links here` };
    }
    if (wt.detached) {
        if (wt.unpushed) return { remove: false, reason: 'detached HEAD with commits on no remote' };
        if (wt.ageDays < STALE_DAYS) return { remove: false, reason: 'detached HEAD, used recently' };
        if (!wt.includeDetached) return { remove: false, reason: 'detached HEAD, stale; pass --include-detached' };
        return { remove: true, reason: `detached HEAD, untouched for ${Math.floor(wt.ageDays)} days` };
    }
    if (!wt.ghOk) return { remove: false, reason: 'pull request state unknown (gh unavailable)' };
    if (!wt.pr) return { remove: false, reason: 'no pull request' };
    if (wt.pr.state === 'OPEN') return { remove: false, reason: `pull request #${wt.pr.number} is open` };
    if (wt.unpushed && !wt.headInPr) {
        return { remove: false, reason: `commits after pull request #${wt.pr.number} that no remote has` };
    }
    return { remove: true, reason: `pull request #${wt.pr.number} ${wt.pr.state.toLowerCase()}` };
};

const linkTargets = worktrees => {
    const linked = new Map();
    for (const wt of worktrees) {
        const link = path.join(wt.path, 'node_modules');
        let target;
        try {
            if (!fs.lstatSync(link).isSymbolicLink()) continue;
            target = path.resolve(path.dirname(link), fs.readlinkSync(link));
        } catch {
            continue;
        }
        for (const other of worktrees) {
            if (other === wt) continue;
            if (target === other.path || target.startsWith(`${other.path}${path.sep}`)) {
                linked.set(other.path, [...(linked.get(other.path) || []), path.basename(wt.path)]);
            }
        }
    }
    return linked;
};

const lastUsedMs = wtPath => {
    const gitDir = tryGit(wtPath, ['rev-parse', '--absolute-git-dir']);
    const candidates = [gitDir && path.join(gitDir, 'index'), gitDir && path.join(gitDir, 'HEAD'), wtPath];
    return Math.max(
        ...candidates.filter(Boolean).map(file => {
            try {
                return fs.statSync(file).mtimeMs;
            } catch {
                return 0;
            }
        })
    );
};

const pullRequestFor = (mainCheckout, branch) => {
    const result = spawnSync(
        'gh',
        ['pr', 'list', '--head', branch, '--state', 'all', '--limit', '1', '--json', 'number,state,headRefOid'],
        { cwd: mainCheckout, encoding: 'utf8' }
    );
    if (result.status !== 0) return { ok: false };
    const [pr] = JSON.parse(result.stdout || '[]');
    return { ok: true, pr: pr || null };
};

const inspect = ({ mainCheckout, includeDetached, now = Date.now() }) => {
    const listed = parseWorktreeList(git(mainCheckout, ['worktree', 'list', '--porcelain']));
    const linked = linkTargets(listed.filter(wt => fs.existsSync(wt.path)));
    const mainReal = fs.realpathSync(mainCheckout);
    return listed.map(wt => {
        const exists = fs.existsSync(wt.path);
        const main = exists && fs.realpathSync(wt.path) === mainReal;
        const entry = {
            path: wt.path,
            branch: wt.branch,
            detached: wt.detached,
            main,
            exists,
            includeDetached,
            linkedFrom: linked.get(wt.path) || [],
            dirty: 0,
            unpushed: false,
            headInPr: false,
            ghOk: true,
            pr: null,
            ageDays: 0,
        };
        if (!exists || main) return entry;
        entry.dirty = (tryGit(wt.path, ['status', '--porcelain']) || '').split('\n').filter(Boolean).length;
        entry.unpushed = Number(tryGit(wt.path, ['rev-list', '--count', 'HEAD', '--not', '--remotes']) || 0) > 0;
        entry.ageDays = (now - lastUsedMs(wt.path)) / DAY_MS;
        if (!wt.detached && wt.branch) {
            const found = pullRequestFor(mainCheckout, wt.branch);
            entry.ghOk = found.ok;
            entry.pr = found.pr || null;
            if (entry.pr) {
                const head = tryGit(wt.path, ['rev-parse', 'HEAD']);
                entry.headInPr =
                    head === entry.pr.headRefOid ||
                    tryGit(wt.path, ['merge-base', '--is-ancestor', 'HEAD', entry.pr.headRefOid]) !== null;
            }
        }
        return entry;
    });
};

const derivedDataFor = (wtPath, home = os.homedir()) => {
    const root = path.join(home, 'Library/Developer/Xcode/DerivedData');
    let names;
    try {
        names = fs.readdirSync(root);
    } catch {
        return [];
    }
    return names
        .map(name => path.join(root, name))
        .filter(dir => {
            try {
                const info = fs.readFileSync(path.join(dir, 'info.plist'), 'utf8');
                return info.includes(`${wtPath}/`);
            } catch {
                return false;
            }
        });
};

const sizeKb = target => {
    const result = spawnSync('du', ['-sk', target], { encoding: 'utf8' });
    return Number(String(result.stdout).split(/\s/)[0]) || 0;
};

const removeWorktree = (mainCheckout, wt, log) => {
    if (fs.existsSync(path.join(wt.path, 'node_modules/nx'))) {
        spawnSync('npx', ['nx', 'daemon', '--stop'], { cwd: wt.path, stdio: 'ignore' });
    }
    for (const dir of derivedDataFor(wt.path)) {
        fs.rmSync(dir, { recursive: true, force: true });
        log(`    removed DerivedData ${abbreviateHome(dir)}`);
    }
    const result = spawnSync('git', ['worktree', 'remove', wt.path], { cwd: mainCheckout, encoding: 'utf8' });
    if (result.status !== 0) {
        log(`    kept: ${(result.stderr || '').trim().split('\n')[0]}`);
        return false;
    }
    return true;
};

const parseArgs = argv => {
    const options = { apply: false, includeDetached: false, sizes: true };
    for (const arg of argv) {
        if (arg === '--apply') options.apply = true;
        else if (arg === '--include-detached') options.includeDetached = true;
        else if (arg === '--no-sizes') options.sizes = false;
        else {
            throw new Error(
                `unknown argument ${arg}\nUsage: yarn worktree:gc [--apply] [--include-detached] [--no-sizes]`
            );
        }
    }
    return options;
};

const main = ({ root = ROOT, argv = process.argv.slice(2), log = console.log } = {}) => {
    const options = parseArgs(argv);
    const mainCheckout = findMainCheckout(root);
    const entries = inspect({ mainCheckout, includeDetached: options.includeDetached });
    const here = fs.realpathSync(root);
    let reclaimKb = 0;
    const targets = [];
    log(options.apply ? 'worktree:gc — removing' : 'worktree:gc — preview (nothing is removed; pass --apply)');
    for (const entry of entries) {
        if (entry.main) continue;
        const verdict = judge(entry);
        if (verdict.remove && entry.exists && fs.realpathSync(entry.path) === here) {
            verdict.remove = false;
            verdict.reason = 'this is the worktree running gc';
        }
        const kb = verdict.remove && options.sizes ? sizeKb(entry.path) : 0;
        reclaimKb += kb;
        const size = verdict.remove && options.sizes ? ` ${(kb / 1024 / 1024).toFixed(1)}G` : '';
        const stale = !verdict.remove && entry.ageDays >= STALE_DAYS ? ' (stale)' : '';
        log(
            `  ${verdict.remove ? 'remove' : 'keep  '}${size}  ${abbreviateHome(entry.path)}${entry.branch ? ` [${entry.branch}]` : ''} — ${verdict.reason}${stale}`
        );
        if (verdict.remove) targets.push(entry);
    }
    if (options.sizes) log(`\n${targets.length} to remove, ${(reclaimKb / 1024 / 1024).toFixed(1)}G by du`);
    else log(`\n${targets.length} to remove`);
    if (!options.apply) return 0;
    let failed = 0;
    for (const entry of targets) {
        log(`  removing ${abbreviateHome(entry.path)}`);
        if (!removeWorktree(mainCheckout, entry, log)) failed += 1;
    }
    spawnSync('git', ['worktree', 'prune'], { cwd: mainCheckout });
    return failed ? 1 : 0;
};

if (require.main === module) {
    try {
        process.exitCode = main();
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}

module.exports = { derivedDataFor, inspect, judge, linkTargets, main, parseArgs };
