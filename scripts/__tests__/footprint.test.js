const footprint = require('../footprint');

describe('footprint — parsing', () => {
    it('reads git worktree list --porcelain', () => {
        const text = [
            'worktree /repo',
            'HEAD abc',
            'branch refs/heads/develop',
            '',
            'worktree /repo/.claude/worktrees/a',
            'HEAD def',
            'detached',
            '',
        ].join('\n');
        expect(footprint.parseWorktreeList(text)).toEqual([
            { path: '/repo', branch: 'develop', detached: false },
            { path: '/repo/.claude/worktrees/a', branch: null, detached: true },
        ]);
    });

    it('reads swap and load', () => {
        expect(footprint.parseSwap('total = 10240.00M  used = 8704.12M  free = 1535.88M  (encrypted)')).toEqual({
            totalKb: 10485760,
            usedKb: 8913019,
        });
        expect(footprint.parseLoad('{ 10.13 16.31 22.27 }')).toEqual({ one: 10.13, five: 16.31, fifteen: 22.27 });
    });

    it('shortens the home directory', () => {
        expect(footprint.abbreviateHome('/Users/a/x', '/Users/a')).toBe('~/x');
        expect(footprint.abbreviateHome('/opt/x', '/Users/a')).toBe('/opt/x');
    });

    it('rejects an unknown argument', () => {
        expect(() => footprint.parseArgs(['--nope'])).toThrow(/unknown argument/);
        expect(() => footprint.parseArgs(['--out'])).toThrow(/needs a file/);
        expect(footprint.parseArgs(['--json', '--no-disk'])).toEqual({ json: true, disk: false, out: null });
    });
});

describe('footprint — processes', () => {
    const ps = [
        '  101 172000  0.5 /node /repo/node_modules/nx/src/daemon/server/start.js',
        '  102 146000  0.1 /node /repo/node_modules/nx/src/project-graph/plugins/isolation/plugin-worker /tmp/x',
        '  103  80000  1.0 /node /repo/.claude/worktrees/a/node_modules/nx/src/daemon/server/start.js',
        '  104 1500000 39.0 /opt/homebrew/bin/watchman --foreground',
        '  105   9000  0.0 launchd_sim /x/CoreSimulator/Devices/y/launchd_bootstrap.plist',
        '  106  50000  0.0 /bin/zsh',
    ].join('\n');

    it('groups the processes the harness starts and skips the rest', () => {
        const groups = footprint.groupProcesses(footprint.parsePs(ps));
        expect(groups.map(group => [group.group, group.count])).toEqual([
            ['nx daemon', 2],
            ['nx plugin worker', 1],
            ['watchman', 1],
            ['ios simulator', 1],
        ]);
        expect(groups[0].rssKb).toBe(252000);
    });

    it('attributes nx processes to the worktree they run from', () => {
        const processes = footprint.parsePs(ps);
        const result = footprint.nxByWorktree(processes, [
            { path: '/repo' },
            { path: '/repo/.claude/worktrees/a' },
            { path: '/repo/.claude/worktrees/b' },
        ]);
        expect(result).toEqual([
            { path: '/repo', daemons: 1, rssKb: 318000 },
            { path: '/repo/.claude/worktrees/a', daemons: 1, rssKb: 80000 },
        ]);
    });
});

describe('footprint — report', () => {
    it('renders links and missing parts without sizes', () => {
        const text = footprint.render(
            {
                takenAt: 't',
                host: { memoryKb: 1048576, cpus: 2 },
                worktreeCount: 1,
                volume: { totalKb: 2097152, usedKb: 1048576, freeKb: 1048576 },
                swap: { totalKb: 1024, usedKb: 512 },
                load: { one: 1, five: 2, fifteen: 3 },
                worktrees: [
                    {
                        path: '/h/repo/.claude/worktrees/a',
                        main: false,
                        branch: 'fix/x',
                        totalKb: 1048576,
                        parts: {
                            node_modules: { link: true, kb: 0 },
                            'rust target': null,
                            '.nx': { link: false, kb: 524288 },
                            'android build': null,
                            'ios Pods': null,
                        },
                    },
                ],
                sharedCaches: [{ label: 'Gradle', kb: 1048576 }],
                processes: [{ group: 'watchman', count: 1, rssKb: 2048, cpu: 1.5 }],
                nxByWorktree: [],
            },
            '/h'
        );
        expect(text).toContain('volume free 1.0G of 2.0G');
        expect(text).toMatch(/1\.0G\s+link\s+-\s+0\.5G\s+-\s+-\s+~\/repo\/\.claude\/worktrees\/a {2}\[fix\/x\]/);
        expect(text).toMatch(/2M\s+1\.5%\s+x1\s+watchman/);
    });
});
