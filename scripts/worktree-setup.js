#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

const LOCAL_FILE_PATHSPECS = [
    ':(glob).env',
    ':(glob).env.*',
    ':(glob)apps/*/.env',
    ':(glob)apps/*/.env.*',
    ':(glob)apps/mobile/ios/Firebase/*.plist',
    ':(glob)apps/mobile/android/app/src/*/google-services.json',
];
const NOT_LOCAL_FILE = /\.example$|signing/;

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const findMainCheckout = root => {
    const common = path.resolve(root, git(root, ['rev-parse', '--git-common-dir']));
    return path.dirname(fs.realpathSync(common));
};

const isInside = (root, file) => {
    const relative = path.relative(root, file);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
};

const listLocalFiles = main =>
    git(main, ['ls-files', '--others', '--ignored', '--exclude-standard', '--', ...LOCAL_FILE_PATHSPECS])
        .split('\n')
        .filter(file => file && !NOT_LOCAL_FILE.test(file))
        .sort();

const describeSource = (main, relative) => {
    const source = path.join(main, relative);
    const stat = fs.lstatSync(source);
    if (stat.isSymbolicLink())
        return { kind: 'link', target: path.resolve(path.dirname(source), fs.readlinkSync(source)) };
    return { kind: 'copy', source };
};

const planLocalFile = ({ root, relative, source, existing }) => {
    const destination = path.join(root, relative);
    if (!isInside(root, destination)) throw new Error(`refusing to write outside the worktree: ${relative}`);
    if (existing) {
        const same = existing.kind === 'link' && source.kind === 'link' && existing.target === source.target;
        return { root, relative, destination, action: same ? 'linked already' : 'kept (exists)' };
    }
    return { root, relative, destination, action: source.kind === 'link' ? 'link' : 'copy', source };
};

const describeExisting = destination => {
    let stat;
    try {
        stat = fs.lstatSync(destination);
    } catch {
        return null;
    }
    if (stat.isSymbolicLink()) {
        return { kind: 'link', target: path.resolve(path.dirname(destination), fs.readlinkSync(destination)) };
    }
    return { kind: 'file' };
};

const applyLocalFile = plan => {
    if (plan.action !== 'link' && plan.action !== 'copy') return;
    fs.mkdirSync(path.dirname(plan.destination), { recursive: true });
    const realDirectory = fs.realpathSync(path.dirname(plan.destination));
    if (!isInside(fs.realpathSync(plan.root), path.join(realDirectory, path.basename(plan.destination)))) {
        throw new Error(`refusing to write outside the worktree: ${plan.relative}`);
    }
    if (plan.action === 'link') fs.symlinkSync(plan.source.target, plan.destination);
    else fs.copyFileSync(plan.source.source, plan.destination, fs.constants.COPYFILE_EXCL);
};

const setupLocalFiles = ({ root, mainCheckout, dryRun }) =>
    listLocalFiles(mainCheckout).map(relative => {
        const plan = planLocalFile({
            root,
            relative,
            source: describeSource(mainCheckout, relative),
            existing: describeExisting(path.join(root, relative)),
        });
        if (!dryRun) applyLocalFile(plan);
        return plan;
    });

const parseLockfile = text => {
    const entries = new Map();
    let patterns = null;
    for (const line of text.split(/\r?\n/)) {
        if (/^\S.*:$/.test(line) && !line.startsWith('#')) {
            patterns = line
                .slice(0, -1)
                .split(/,\s*/)
                .map(pattern => pattern.replace(/^"|"$/g, ''));
        } else if (patterns && /^ {2}resolved /.test(line)) {
            const resolved = line.replace(/^ {2}resolved\s+/, '').replace(/^"|"$/g, '');
            for (const pattern of patterns) entries.set(pattern, resolved);
            patterns = null;
        }
    }
    return entries;
};

const nodeModulesDrift = root => {
    let integrity;
    try {
        integrity = JSON.parse(fs.readFileSync(path.join(root, 'node_modules/.yarn-integrity'), 'utf8'));
    } catch {
        return { inSync: false, reason: 'node_modules has no yarn integrity file' };
    }
    const lock = parseLockfile(fs.readFileSync(path.join(root, 'yarn.lock'), 'utf8'));
    const installed = integrity.lockfileEntries || {};
    const missing = [...lock]
        .filter(([pattern, resolved]) => installed[pattern] !== resolved)
        .map(([pattern]) => pattern);
    const extra = Object.keys(installed).filter(pattern => !lock.has(pattern));
    if (!missing.length && !extra.length) return { inSync: true };
    return {
        inSync: false,
        reason: `${missing.length} lockfile entr${missing.length === 1 ? 'y differs' : 'ies differ'} from node_modules, ${extra.length} installed entr${extra.length === 1 ? 'y is' : 'ies are'} gone from yarn.lock`,
        sample: [...missing, ...extra].slice(0, 5),
    };
};

const expandWorkspacePattern = (root, pattern) => {
    let dirs = [''];
    for (const segment of pattern.split('/').filter(Boolean)) {
        if (segment !== '*' && /[*?[\]{}!]/.test(segment)) {
            throw new Error(`workspace pattern ${pattern} uses a glob worktree:setup does not expand`);
        }
        dirs = dirs.flatMap(dir => {
            if (segment !== '*') return [path.join(dir, segment)];
            let entries;
            try {
                entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
            } catch {
                return [];
            }
            return entries
                .filter(entry => entry.name !== 'node_modules' && !entry.name.startsWith('.'))
                .filter(
                    entry =>
                        entry.isDirectory() || (entry.isSymbolicLink() && isDirectory(path.join(root, dir, entry.name)))
                )
                .map(entry => path.join(dir, entry.name));
        });
    }
    return dirs;
};

const listWorkspacePackages = root => {
    const { workspaces = [] } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const patterns = Array.isArray(workspaces) ? workspaces : workspaces.packages || [];
    const packages = new Map();
    for (const dir of patterns.flatMap(pattern => expandWorkspacePattern(root, pattern))) {
        let manifest;
        try {
            manifest = JSON.parse(fs.readFileSync(path.join(root, dir, 'package.json'), 'utf8'));
        } catch {
            continue;
        }
        const { name, version } = manifest;
        if (!name || !version) continue;
        if (packages.has(name))
            throw new Error(`workspace ${name} is declared twice: ${packages.get(name)} and ${dir}`);
        packages.set(name, dir);
    }
    return packages;
};

const isDirectory = file => {
    try {
        return fs.statSync(file).isDirectory();
    } catch {
        return false;
    }
};

const realpathOrNull = file => {
    try {
        return fs.realpathSync(file);
    } catch {
        return null;
    }
};

const planWorkspaceLinks = root => {
    const modules = path.join(root, 'node_modules');
    if (!fs.existsSync(modules)) return { skipped: 'no node_modules' };
    const shared = fs.realpathSync(modules);
    if (isSymlink(modules) || !isInside(fs.realpathSync(root), shared)) {
        return { skipped: `node_modules is shared with ${shared}` };
    }
    const packages = listWorkspacePackages(root);
    const plans = [];
    for (const [name, dir] of packages) {
        const link = path.join(modules, name);
        const target = path.join(root, dir);
        const plan = { name, dir, link, target: path.relative(path.dirname(link), target) };
        if (!isSymlink(link) && !fs.existsSync(link)) plans.push({ ...plan, action: 'link' });
        else if (!isSymlink(link)) plans.push({ ...plan, action: 'conflict' });
        else if (realpathOrNull(link) !== fs.realpathSync(target)) plans.push({ ...plan, action: 'relink' });
    }
    const scopes = new Set([...packages.keys()].filter(name => name.startsWith('@')).map(name => name.split('/')[0]));
    for (const scope of scopes) {
        let entries = [];
        try {
            entries = fs.readdirSync(path.join(modules, scope));
        } catch {
            continue;
        }
        for (const entry of entries) {
            const name = `${scope}/${entry}`;
            const link = path.join(modules, name);
            if (!packages.has(name) && isSymlink(link) && !realpathOrNull(link)) {
                plans.push({ name, link, action: 'unlink' });
            }
        }
    }
    return { plans };
};

const applyWorkspaceLink = plan => {
    if (plan.action === 'relink' || plan.action === 'unlink') fs.unlinkSync(plan.link);
    if (plan.action === 'link' || plan.action === 'relink') {
        fs.mkdirSync(path.dirname(plan.link), { recursive: true });
        fs.symlinkSync(plan.target, plan.link);
    }
};

const describeWorkspaceLink = (plan, dryRun) => {
    if (plan.action === 'conflict')
        return `${plan.name} is a real folder, not a link to ${plan.dir}; remove it and run again`;
    if (plan.action === 'unlink') return `${dryRun ? 'would remove' : 'removed'} ${plan.name}, a broken link`;
    const verb = plan.action === 'link' ? 'link' : 'relink';
    return `${dryRun ? `would ${verb}` : `${verb}ed`} ${plan.name} -> ${plan.dir}`;
};

const planNodeModulesClone = ({ root, mainCheckout, platform = process.platform }) => {
    const target = path.join(root, 'node_modules');
    if (fs.existsSync(target) || isSymlink(target)) return { clone: false, reason: 'node_modules already exists' };
    if (platform !== 'darwin') return { clone: false, reason: 'copy-on-write cloning needs macOS (APFS)' };
    if (!fs.existsSync(path.join(mainCheckout, 'node_modules'))) {
        return { clone: false, reason: 'the main checkout has no node_modules' };
    }
    return { clone: true, source: path.join(mainCheckout, 'node_modules'), target };
};

const isSymlink = file => {
    try {
        return fs.lstatSync(file).isSymbolicLink();
    } catch {
        return false;
    }
};

const cloneNodeModules = plan => {
    const result = spawnSync('cp', ['-c', '-R', plan.source, plan.target], { stdio: ['ignore', 'ignore', 'pipe'] });
    if (result.status === 0) return true;
    fs.rmSync(plan.target, { recursive: true, force: true });
    return false;
};

const NO_DAEMON_LINE = 'NX_DAEMON=false';

const MAIN_DAEMON_LINE = 'NX_DAEMON=true';
const DAEMON_SETTING = /^\s*NX_DAEMON\s*=.*$/m;

const planDaemonLine = (root, line) => {
    const file = path.join(root, '.env.local');
    if (isSymlink(file)) return { file, line, action: `kept (.env.local is a link; add ${line} by hand)` };
    let text = '';
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch {
        return { file, line, action: 'create' };
    }
    if (DAEMON_SETTING.test(text)) return { file, line, action: 'kept (NX_DAEMON already set)' };
    return { file, line, action: 'append', separator: text.length && !text.endsWith('\n') ? '\n' : '' };
};

const applyDaemonLine = plan => {
    if (plan.action === 'create') fs.writeFileSync(plan.file, `${plan.line}\n`);
    else if (plan.action === 'append') fs.appendFileSync(plan.file, `${plan.separator}${plan.line}\n`);
};

const planNoDaemon = root => planDaemonLine(root, NO_DAEMON_LINE);
const applyNoDaemon = applyDaemonLine;

const dropCopiedDaemonLine = (root, localFiles) => {
    if (!localFiles.some(plan => plan.relative === '.env.local' && plan.action === 'copy')) return;
    const file = path.join(root, '.env.local');
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    fs.writeFileSync(file, lines.filter(line => !DAEMON_SETTING.test(line)).join('\n'));
};

const describeDaemonLine = (plan, dryRun) =>
    ['create', 'append'].includes(plan.action)
        ? `${dryRun ? 'would ' : ''}${plan.action} ${plan.line} in .env.local`
        : plan.action;

const setupMainDaemon = ({ mainCheckout, dryRun }) => {
    const plan = planDaemonLine(mainCheckout, MAIN_DAEMON_LINE);
    if (!dryRun) applyDaemonLine(plan);
    const note = isSymlink(plan.file)
        ? `kept (.env.local is a link that worktrees share; start Nx with ${MAIN_DAEMON_LINE} in the environment instead)`
        : describeDaemonLine(plan, dryRun);
    console.log(`nx daemon (main checkout): ${note}`);
    return plan;
};

const WATCHMAN_CONFIG = '.watchmanconfig';
const DEFAULT_WATCHMAN_CONFIG = '{"ignore_dirs": [".claude"]}\n';

const planWatchmanConfig = ({ root, mainCheckout }) => {
    const file = path.join(root, WATCHMAN_CONFIG);
    if (fs.existsSync(file)) return { file, action: 'kept' };
    let content = DEFAULT_WATCHMAN_CONFIG;
    try {
        content = fs.readFileSync(path.join(mainCheckout, WATCHMAN_CONFIG), 'utf8');
    } catch {
        content = DEFAULT_WATCHMAN_CONFIG;
    }
    const exclude = path.join(
        git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
        'info',
        'exclude'
    );
    return { file, action: 'create', content, exclude };
};

const applyWatchmanConfig = plan => {
    if (plan.action !== 'create') return;
    fs.writeFileSync(plan.file, plan.content);
    let text = '';
    try {
        text = fs.readFileSync(plan.exclude, 'utf8');
    } catch {
        fs.mkdirSync(path.dirname(plan.exclude), { recursive: true });
    }
    if (text.split('\n').includes(`/${WATCHMAN_CONFIG}`)) return;
    fs.appendFileSync(plan.exclude, `${text.length && !text.endsWith('\n') ? '\n' : ''}/${WATCHMAN_CONFIG}\n`);
};

const linkedWorktrees = mainCheckout =>
    git(mainCheckout, ['worktree', 'list', '--porcelain'])
        .split('\n')
        .filter(line => line.startsWith('worktree '))
        .map(line => line.slice('worktree '.length))
        .filter(dir => fs.realpathSync(dir) !== fs.realpathSync(mainCheckout) && fs.existsSync(dir));

const describePlan = (plan, label, dryRun) =>
    ['create', 'append'].includes(plan.action) ? `${dryRun ? 'would ' : ''}${plan.action} ${label}` : plan.action;

const tuneAll = ({ root = ROOT, dryRun = false } = {}) => {
    const mainCheckout = findMainCheckout(root);
    const worktrees = linkedWorktrees(mainCheckout);
    console.log(`worktree:setup --all — ${worktrees.length} linked worktree(s)${dryRun ? ' (dry run)' : ''}`);
    setupMainDaemon({ mainCheckout, dryRun });
    for (const dir of worktrees) {
        const noDaemon = planNoDaemon(dir);
        const watchman = planWatchmanConfig({ root: dir, mainCheckout });
        if (!dryRun) {
            applyNoDaemon(noDaemon);
            applyWatchmanConfig(watchman);
            spawnSync('npx', ['nx', 'daemon', '--stop'], { cwd: dir, stdio: 'ignore' });
        }
        console.log(
            `  ${dir}\n    nx daemon: ${describePlan(noDaemon, NO_DAEMON_LINE, dryRun)}${dryRun ? '' : ', stopped'}\n    watchman: ${describePlan(watchman, WATCHMAN_CONFIG, dryRun)}`
        );
    }
    if (!dryRun) {
        console.log(
            '\nEvery worktree now has its own .watchmanconfig. Restart watchman (watchman shutdown-server) when no Metro is running so the old watches drop.'
        );
    }
    return 0;
};

const run = (root, cmd, args, env = {}) =>
    spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, NX_DAEMON: 'false', ...env } }).status;

const dirtyFiles = root =>
    execFileSync('git', ['status', '--porcelain', '-z', '--no-renames'], { cwd: root, encoding: 'utf8' })
        .split('\0')
        .filter(Boolean)
        .map(entry => entry.slice(3));

const main = ({ root = ROOT, dryRun = false } = {}) => {
    const mainCheckout = findMainCheckout(root);
    if (fs.realpathSync(root) === fs.realpathSync(mainCheckout)) {
        console.error('worktree:setup prepares a linked worktree; this is the main checkout. Nothing was changed.');
        return 2;
    }
    let failed = false;
    console.log(
        `worktree: ${root}\nmain checkout: ${mainCheckout}\n\nenv and Firebase files (values are never printed):`
    );
    const localFiles = setupLocalFiles({ root, mainCheckout, dryRun });
    for (const plan of localFiles) console.log(`  ${plan.action.padEnd(15)} ${plan.relative}`);
    if (!dryRun) dropCopiedDaemonLine(root, localFiles);

    const noDaemon = planNoDaemon(root);
    if (!dryRun) applyNoDaemon(noDaemon);
    console.log(`\nnx daemon: ${describeDaemonLine(noDaemon, dryRun)}`);
    setupMainDaemon({ mainCheckout, dryRun });

    const watchman = planWatchmanConfig({ root, mainCheckout });
    if (!dryRun) applyWatchmanConfig(watchman);
    console.log(`watchman: ${describePlan(watchman, WATCHMAN_CONFIG, dryRun)}`);

    const clonePlan = planNodeModulesClone({ root, mainCheckout });
    if (clonePlan.clone) {
        if (dryRun) {
            console.log('node_modules: would clone the main checkout copy (APFS copy-on-write)');
        } else if (cloneNodeModules(clonePlan)) {
            console.log('node_modules: cloned from the main checkout (APFS copy-on-write)');
        } else {
            console.log('node_modules: clone failed (not APFS?); installing instead');
        }
    } else {
        console.log(`node_modules: not cloned — ${clonePlan.reason}`);
    }

    const tokenSet = Boolean(process.env.NODE_AUTH_TOKEN);
    console.log(`\nNODE_AUTH_TOKEN: ${tokenSet ? 'set' : 'not set'}`);

    const drift = nodeModulesDrift(root);
    if (drift.inSync) {
        console.log('node_modules: matches yarn.lock');
    } else {
        console.log(`node_modules: ${drift.reason}${drift.sample ? ` (e.g. ${drift.sample.join(', ')})` : ''}`);
        if (dryRun) {
            console.log('  would run: SKIP_MOBILE_POD=1 yarn install --frozen-lockfile');
        } else if (!tokenSet) {
            console.error(
                '  cannot install: the private registry needs NODE_AUTH_TOKEN (see .npmrc). Export it in this shell and run again.'
            );
            failed = true;
        } else {
            const mobilePackage = 'apps/mobile/package.json';
            const mobileWasClean = !dirtyFiles(root).includes(mobilePackage);
            const status = run(root, 'yarn', ['install', '--frozen-lockfile'], { SKIP_MOBILE_POD: '1' });
            if (status !== 0) failed = true;
            if (mobileWasClean && dirtyFiles(root).includes(mobilePackage)) {
                git(root, ['checkout', '--', mobilePackage]);
                console.log(`  restored ${mobilePackage}, which the install rewrote`);
            }
        }
    }

    const links = planWorkspaceLinks(root);
    if (links.skipped) {
        console.log(`workspace links: skipped — ${links.skipped}`);
    } else if (!links.plans.length) {
        console.log('workspace links: match the root workspaces');
    } else {
        console.log('workspace links:');
        for (const plan of links.plans) {
            if (!dryRun && plan.action !== 'conflict') applyWorkspaceLink(plan);
            if (!dryRun && plan.action === 'conflict') failed = true;
            console.log(`  ${describeWorkspaceLink(plan, dryRun)}`);
        }
    }

    if (dryRun) {
        console.log('\nnx sync: skipped (dry run)');
    } else {
        const before = new Set(dirtyFiles(root));
        const status = run(root, 'npx', ['nx', 'sync'], { NODE_AUTH_TOKEN: process.env.NODE_AUTH_TOKEN || 'unused' });
        const changed = dirtyFiles(root).filter(file => !before.has(file));
        if (status !== 0) failed = true;
        console.log(
            changed.length
                ? `\nnx sync changed ${changed.length} file(s) — develop is out of sync; keep them out of an unrelated PR:\n${changed.map(file => `  ${file}`).join('\n')}`
                : '\nnx sync: nothing to change'
        );
    }
    return failed ? 1 : 0;
};

if (require.main === module) {
    const args = process.argv.slice(2);
    const unknown = args.filter(arg => !['--dry-run', '--all'].includes(arg));
    if (unknown.length) {
        console.error(`unknown argument ${unknown[0]}\nUsage: yarn worktree:setup [--all] [--dry-run]`);
        process.exitCode = 2;
    } else {
        try {
            const run = args.includes('--all') ? tuneAll : main;
            process.exitCode = run({ dryRun: args.includes('--dry-run') });
        } catch (error) {
            console.error(error.message);
            process.exitCode = 2;
        }
    }
}

module.exports = {
    dropCopiedDaemonLine,
    setupMainDaemon,
    applyNoDaemon,
    applyWatchmanConfig,
    planWatchmanConfig,
    linkedWorktrees,
    tuneAll,
    planNoDaemon,
    planNodeModulesClone,
    dirtyFiles,
    findMainCheckout,
    listLocalFiles,
    planLocalFile,
    setupLocalFiles,
    parseLockfile,
    nodeModulesDrift,
    listWorkspacePackages,
    planWorkspaceLinks,
    applyWorkspaceLink,
    isInside,
    main,
};
