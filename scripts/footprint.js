#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

const WORKTREE_PARTS = [
    ['node_modules', 'node_modules'],
    ['rust target', 'apps/desktop-studio/target'],
    ['.nx', '.nx'],
    ['android build', 'apps/mobile/android/app/build'],
    ['ios Pods', 'apps/mobile/ios/Pods'],
];

const SHARED_CACHES = [
    ['Xcode DerivedData', 'Library/Developer/Xcode/DerivedData'],
    ['iOS simulator devices', 'Library/Developer/CoreSimulator/Devices'],
    ['iOS DeviceSupport', 'Library/Developer/Xcode/iOS DeviceSupport'],
    ['Android emulator images', '.android/avd'],
    ['Gradle', '.gradle'],
    ['Yarn cache', 'Library/Caches/Yarn'],
    ['CocoaPods cache', 'Library/Caches/CocoaPods'],
    ['cargo registry', '.cargo/registry'],
];

const PROCESS_GROUPS = [
    ['nx daemon', /nx\/src\/daemon\/server\//],
    ['nx plugin worker', /nx\/src\/project-graph\/plugins\/isolation\/plugin-worker/],
    ['watchman', /(^|\/)watchman(\s|$)/],
    ['metro', /react-native(\/cli)?\S* start|metro/],
    ['vite', /\/vite(\.js)?(\s|$)|vite\/bin/],
    ['cargo / rustc', /(^|\/)(cargo|rustc)(\s|$)/],
    ['gradle', /GradleDaemon|kotlin-daemon/],
    ['xcodebuild', /(^|\/)xcodebuild(\s|$)/],
    ['ios simulator', /CoreSimulator|launchd_sim|\/Simulator\.app\//],
    ['android emulator', /qemu-system|\/emulator(\s|$)/],
];

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const findMainCheckout = root => {
    const common = path.resolve(root, git(root, ['rev-parse', '--git-common-dir']));
    return path.dirname(fs.realpathSync(common));
};

const parseWorktreeList = text =>
    text
        .split(/\n\n+/)
        .map(block => block.trim())
        .filter(Boolean)
        .map(block => {
            const entry = { path: '', branch: null, detached: false };
            for (const line of block.split('\n')) {
                if (line.startsWith('worktree ')) entry.path = line.slice('worktree '.length);
                else if (line.startsWith('branch ')) {
                    entry.branch = line.slice('branch '.length).replace(/^refs\/heads\//, '');
                } else if (line === 'detached') entry.detached = true;
            }
            return entry;
        });

const abbreviateHome = (text, home = os.homedir()) =>
    home && text.startsWith(home) ? `~${text.slice(home.length)}` : text;

const sizeKb = target => {
    let stat;
    try {
        stat = fs.lstatSync(target);
    } catch {
        return null;
    }
    if (stat.isSymbolicLink()) return { link: true, kb: 0 };
    try {
        const out = execFileSync('du', ['-sk', target], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        return { link: false, kb: Number(out.split(/\s/)[0]) || 0 };
    } catch (error) {
        const out = String(error.stdout || '');
        return { link: false, kb: Number(out.split(/\s/)[0]) || 0 };
    }
};

const volumeFreeKb = target => {
    const lines = execFileSync('df', ['-k', target], { encoding: 'utf8' }).trim().split('\n');
    const cols = lines[lines.length - 1].split(/\s+/);
    return { totalKb: Number(cols[1]), usedKb: Number(cols[2]), freeKb: Number(cols[3]) };
};

const classifyProcess = command => {
    for (const [group, pattern] of PROCESS_GROUPS) if (pattern.test(command)) return group;
    return null;
};

const parsePs = text =>
    text
        .split('\n')
        .map(line => line.trim().match(/^(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/))
        .filter(Boolean)
        .map(([, pid, rss, cpu, command]) => ({ pid: Number(pid), rssKb: Number(rss), cpu: Number(cpu), command }));

const groupProcesses = processes => {
    const groups = new Map();
    for (const proc of processes) {
        const group = classifyProcess(proc.command);
        if (!group) continue;
        const entry = groups.get(group) || { group, count: 0, rssKb: 0, cpu: 0 };
        entry.count += 1;
        entry.rssKb += proc.rssKb;
        entry.cpu += proc.cpu;
        groups.set(group, entry);
    }
    return PROCESS_GROUPS.map(([group]) => groups.get(group)).filter(Boolean);
};

const nxByWorktree = (processes, worktrees) =>
    worktrees
        .map(wt => {
            const mine = processes.filter(
                proc => /nx\/src\//.test(proc.command) && proc.command.includes(`${wt.path}/node_modules/`)
            );
            return {
                path: wt.path,
                daemons: mine.filter(proc => /daemon\/server\//.test(proc.command)).length,
                rssKb: mine.reduce((sum, proc) => sum + proc.rssKb, 0),
            };
        })
        .filter(entry => entry.daemons || entry.rssKb);

const parseSwap = text => {
    const pick = key => {
        const match = text.match(new RegExp(`${key} = ([\\d.]+)M`));
        return match ? Math.round(Number(match[1]) * 1024) : null;
    };
    return { totalKb: pick('total'), usedKb: pick('used') };
};

const parseLoad = text => {
    const nums = text.replace(/[{}]/g, ' ').trim().split(/\s+/).map(Number);
    return { one: nums[0], five: nums[1], fifteen: nums[2] };
};

const sysctl = key => {
    try {
        return execFileSync('sysctl', ['-n', key], { encoding: 'utf8' }).trim();
    } catch {
        return '';
    }
};

const collect = ({ root = ROOT, disk = true, home = os.homedir() } = {}) => {
    const mainCheckout = findMainCheckout(root);
    const worktrees = parseWorktreeList(git(mainCheckout, ['worktree', 'list', '--porcelain']));
    const report = {
        takenAt: new Date().toISOString(),
        host: { memoryKb: Math.round(Number(sysctl('hw.memsize')) / 1024) || null, cpus: os.cpus().length },
        worktreeCount: worktrees.length - 1,
        volume: volumeFreeKb(mainCheckout),
    };
    if (disk) {
        report.worktrees = worktrees.map(wt => {
            const parts = {};
            for (const [label, relative] of WORKTREE_PARTS) parts[label] = sizeKb(path.join(wt.path, relative));
            return {
                path: wt.path,
                main: fs.existsSync(wt.path) && fs.realpathSync(wt.path) === fs.realpathSync(mainCheckout),
                branch: wt.branch,
                detached: wt.detached,
                totalKb: (sizeKb(wt.path) || { kb: 0 }).kb,
                parts,
            };
        });
        report.sharedCaches = SHARED_CACHES.map(([label, relative]) => ({
            label,
            path: path.join(home, relative),
            kb: (sizeKb(path.join(home, relative)) || { kb: 0 }).kb,
        }));
    }
    const processes = parsePs(execFileSync('ps', ['-axo', 'pid=,rss=,pcpu=,command='], { encoding: 'utf8' }));
    report.processes = groupProcesses(processes);
    report.nxByWorktree = nxByWorktree(processes, worktrees);
    report.swap = parseSwap(sysctl('vm.swapusage'));
    report.load = parseLoad(sysctl('vm.loadavg'));
    return report;
};

const gb = kb => (kb == null ? '-' : `${(kb / 1024 / 1024).toFixed(1)}G`);
const mb = kb => (kb == null ? '-' : `${Math.round(kb / 1024)}M`);
const pad = (text, width) => String(text).padEnd(width);

const render = (report, home = os.homedir()) => {
    const out = [];
    const short = text => abbreviateHome(text, home);
    out.push(`taken ${report.takenAt}  memory ${gb(report.host.memoryKb)}  cpus ${report.host.cpus}`);
    out.push(
        `volume free ${gb(report.volume.freeKb)} of ${gb(report.volume.totalKb)}  ·  linked worktrees ${report.worktreeCount}`
    );
    out.push(
        `swap ${mb(report.swap.usedKb)} of ${mb(report.swap.totalKb)}  ·  load ${report.load.one} / ${report.load.five} / ${report.load.fifteen}`
    );
    if (report.worktrees) {
        out.push('', 'worktrees (du counts APFS clones in full; judge disk by volume free)');
        const labels = WORKTREE_PARTS.map(([label]) => label);
        out.push(`  ${pad('total', 8)}${labels.map(label => pad(label, 15)).join('')}worktree`);
        const sorted = [...report.worktrees].sort((a, b) => b.totalKb - a.totalKb);
        for (const wt of sorted) {
            const cells = labels.map(label => {
                const part = wt.parts[label];
                return pad(part == null ? '-' : part.link ? 'link' : gb(part.kb), 15);
            });
            const name = wt.main ? `${short(wt.path)} (main)` : short(wt.path);
            out.push(`  ${pad(gb(wt.totalKb), 8)}${cells.join('')}${name}${wt.branch ? `  [${wt.branch}]` : ''}`);
        }
        out.push('', 'shared caches');
        for (const cache of report.sharedCaches) out.push(`  ${pad(gb(cache.kb), 8)}${cache.label}`);
    }
    out.push('', 'processes');
    for (const group of report.processes) {
        out.push(
            `  ${pad(mb(group.rssKb), 8)}${pad(`${group.cpu.toFixed(1)}%`, 9)}x${pad(group.count, 5)}${group.group}`
        );
    }
    if (report.nxByWorktree.length) {
        out.push('', 'nx by worktree');
        for (const entry of report.nxByWorktree) {
            out.push(`  ${pad(mb(entry.rssKb), 8)}daemons ${entry.daemons}  ${short(entry.path)}`);
        }
    }
    return out.join('\n');
};

const parseArgs = argv => {
    const options = { json: false, disk: true, out: null };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--json') options.json = true;
        else if (arg === '--no-disk') options.disk = false;
        else if (arg === '--out') options.out = argv[++i];
        else {
            throw new Error(
                `unknown argument ${arg}\nUsage: yarn harness:footprint [--json] [--no-disk] [--out <file>]`
            );
        }
    }
    if (options.out === undefined) throw new Error('--out needs a file');
    return options;
};

const main = (argv = process.argv.slice(2)) => {
    const options = parseArgs(argv);
    const report = collect({ disk: options.disk });
    if (options.out) fs.writeFileSync(options.out, `${JSON.stringify(report, null, 2)}\n`);
    console.log(options.json ? JSON.stringify(report, null, 2) : render(report));
    return 0;
};

if (require.main === module) {
    try {
        process.exitCode = main();
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}

module.exports = {
    abbreviateHome,
    classifyProcess,
    collect,
    groupProcesses,
    nxByWorktree,
    parseArgs,
    parseLoad,
    parsePs,
    parseSwap,
    parseWorktreeList,
    render,
};
