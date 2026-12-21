const fs = require('fs');
const os = require('os');
const path = require('path');

const gc = require('../worktree-gc');

const base = {
    path: '/r/.claude/worktrees/a',
    branch: 'fix/a',
    detached: false,
    main: false,
    exists: true,
    includeDetached: false,
    linkedFrom: [],
    dirty: 0,
    unpushed: false,
    headInPr: false,
    ghOk: true,
    pr: { number: 7, state: 'MERGED', headRefOid: 'abc' },
    ageDays: 1,
};

describe('worktree gc — judge', () => {
    it('removes a clean worktree whose pull request merged or closed', () => {
        expect(gc.judge(base)).toEqual({ remove: true, reason: 'pull request #7 merged' });
        expect(gc.judge({ ...base, pr: { ...base.pr, state: 'CLOSED' } }).remove).toBe(true);
    });

    it('removes a squash-merged branch whose commits are all in the pull request', () => {
        expect(gc.judge({ ...base, unpushed: true, headInPr: true }).remove).toBe(true);
    });

    it.each([
        ['main checkout', { main: true }],
        ['uncommitted changes (3 files)', { dirty: 3 }],
        ['links here', { linkedFrom: ['b'] }],
        ['commits after pull request', { unpushed: true }],
        ['is open', { pr: { number: 7, state: 'OPEN' } }],
        ['no pull request', { pr: null }],
        ['gh unavailable', { ghOk: false }],
        ['folder is gone', { exists: false }],
    ])('keeps a worktree: %s', (reason, change) => {
        const verdict = gc.judge({ ...base, ...change });
        expect(verdict.remove).toBe(false);
        expect(verdict.reason).toContain(reason);
    });

    it('removes a detached worktree only when stale, pushed and asked for', () => {
        const detached = { ...base, branch: null, detached: true, pr: null };
        expect(gc.judge({ ...detached, ageDays: 2, includeDetached: true }).remove).toBe(false);
        expect(gc.judge({ ...detached, ageDays: 9 }).reason).toContain('--include-detached');
        expect(gc.judge({ ...detached, ageDays: 9, includeDetached: true, unpushed: true }).remove).toBe(false);
        expect(gc.judge({ ...detached, ageDays: 9, includeDetached: true }).remove).toBe(true);
    });
});

describe('worktree gc — filesystem', () => {
    let tmp;
    beforeEach(() => {
        tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wt-gc-')));
    });
    afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

    it('finds worktrees whose node_modules another worktree links to', () => {
        const a = path.join(tmp, 'a');
        const b = path.join(tmp, 'b');
        const c = path.join(tmp, 'c');
        for (const dir of [a, b, c]) fs.mkdirSync(dir);
        fs.mkdirSync(path.join(a, 'node_modules'));
        fs.symlinkSync('../a/node_modules', path.join(b, 'node_modules'));
        const linked = gc.linkTargets([{ path: a }, { path: b }, { path: c }]);
        expect([...linked]).toEqual([[a, ['b']]]);
    });

    it('finds the DerivedData folders built from a worktree', () => {
        const root = path.join(tmp, 'Library/Developer/Xcode/DerivedData');
        const mine = path.join(root, 'Chatic-aaa');
        const other = path.join(root, 'Chatic-bbb');
        for (const dir of [mine, other]) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(mine, 'info.plist'), '<string>/r/wt/a/apps/mobile/ios/Chatic.xcworkspace</string>');
        fs.writeFileSync(
            path.join(other, 'info.plist'),
            '<string>/r/wt/ab/apps/mobile/ios/Chatic.xcworkspace</string>'
        );
        expect(gc.derivedDataFor('/r/wt/a', tmp)).toEqual([mine]);
        expect(gc.derivedDataFor('/r/wt/none', path.join(tmp, 'missing'))).toEqual([]);
    });

    it('rejects an unknown argument', () => {
        expect(() => gc.parseArgs(['--force'])).toThrow(/unknown argument/);
        expect(gc.parseArgs(['--apply', '--no-sizes'])).toEqual({ apply: true, includeDetached: false, sizes: false });
    });
});
