const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const heavy = require('../heavy-slot');

const owner = pid => ({ pid, command: 'cargo build', worktree: '/w', since: 't' });

describe('heavy slot — slots', () => {
    let dir;
    beforeEach(() => {
        dir = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-'))), 'slots');
    });
    afterEach(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));

    it('hands out at most the configured number of slots', () => {
        const alive = () => true;
        const first = heavy.tryAcquire({ dir, slots: 2, owner: owner(1), alive });
        const second = heavy.tryAcquire({ dir, slots: 2, owner: owner(2), alive });
        expect(path.basename(first)).toBe('slot-1');
        expect(path.basename(second)).toBe('slot-2');
        expect(heavy.tryAcquire({ dir, slots: 2, owner: owner(3), alive })).toBeNull();
        expect(heavy.holders(dir).map(held => held.pid)).toEqual([1, 2]);
    });

    it('takes over a slot whose owner is gone', () => {
        heavy.tryAcquire({ dir, slots: 1, owner: owner(1), alive: () => true });
        const slot = heavy.tryAcquire({ dir, slots: 1, owner: owner(2), alive: pid => pid !== 1 });
        expect(path.basename(slot)).toBe('slot-1');
        expect(heavy.holders(dir).map(held => held.pid)).toEqual([2]);
    });

    it('gives up after the wait limit and says who holds the slots', () => {
        heavy.tryAcquire({ dir, slots: 1, owner: owner(process.pid) });
        const lines = [];
        const slot = heavy.acquire({
            dir,
            slots: 1,
            waitMs: 30,
            owner: owner(99),
            log: line => lines.push(line),
            pollMs: 5,
            reportMs: 0,
        });
        expect(slot).toBeNull();
        expect(lines[0]).toContain('all 1 slots busy');
        expect(lines[0]).toContain(`pid ${process.pid}`);
    });
});

describe('heavy slot — settings and arguments', () => {
    it('reads the slot count and wait, and skips the lock in CI or at zero slots', () => {
        expect(heavy.settings({})).toEqual({ slots: 3, waitMs: 1200000, locked: true });
        expect(heavy.settings({ DOU_HEAVY_SLOTS: '0' }).locked).toBe(false);
        expect(heavy.settings({ CI: 'true' }).locked).toBe(false);
        expect(heavy.settings({ DOU_HEAVY_WAIT_MIN: '1' }).waitMs).toBe(60000);
        expect(() => heavy.settings({ DOU_HEAVY_SLOTS: 'x' })).toThrow(/whole number/);
    });

    it('needs a command after --', () => {
        expect(() => heavy.parseArgs(['cargo'])).toThrow(/Usage/);
        expect(() => heavy.parseArgs(['--x', '--', 'cargo'])).toThrow(/unknown argument/);
        expect(heavy.parseArgs(['--cargo-target', '--', 'cargo', 'build'])).toEqual({
            cargoTarget: true,
            command: 'cargo',
            args: ['build'],
        });
    });

    it('defaults the slot folder to the user cache', () => {
        expect(heavy.slotDir({})).toBe(path.join(os.homedir(), '.cache', 'dou-app', 'heavy-slots'));
        expect(heavy.slotDir({ DOU_HEAVY_DIR: '/x' })).toBe('/x');
    });
});

describe('heavy slot — running', () => {
    let tmp;
    beforeEach(() => {
        tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-run-')));
    });
    afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

    it('points cargo at the main checkout target from a linked worktree', () => {
        const main = path.join(tmp, 'main');
        fs.mkdirSync(main);
        const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'ignore' });
        git(main, 'init', '-q');
        git(main, '-c', 'user.email=a@b', '-c', 'user.name=a', 'commit', '-q', '--allow-empty', '-m', 'x');
        git(main, 'worktree', 'add', '-q', '--detach', path.join(tmp, 'wt'));
        expect(heavy.cargoTargetEnv({ cwd: path.join(tmp, 'wt'), env: {} })).toEqual({
            CARGO_TARGET_DIR: path.join(main, 'apps', 'desktop-studio', 'target'),
        });
        expect(heavy.cargoTargetEnv({ cwd: path.join(tmp, 'wt'), env: { CARGO_TARGET_DIR: '/t' } })).toEqual({});
        expect(heavy.cargoTargetEnv({ cwd: tmp, env: {} })).toEqual({});
    });

    it('passes the exit code through and frees the slot', async () => {
        const env = { ...process.env, DOU_HEAVY_DIR: path.join(tmp, 'slots'), DOU_HEAVY_SLOTS: '1', CI: '' };
        const code = await heavy.main({
            argv: ['--', process.execPath, '-e', 'process.exit(3)'],
            env,
            cwd: tmp,
            log: () => undefined,
        });
        expect(code).toBe(3);
        expect(heavy.holders(path.join(tmp, 'slots'))).toEqual([]);
    });

    it('returns 75 when no slot frees up in time', async () => {
        const dir = path.join(tmp, 'slots');
        heavy.tryAcquire({ dir, slots: 1, owner: owner(process.pid) });
        const code = await heavy.main({
            argv: ['--', process.execPath, '-e', ''],
            env: { DOU_HEAVY_DIR: dir, DOU_HEAVY_SLOTS: '1', DOU_HEAVY_WAIT_MIN: '0' },
            cwd: tmp,
            log: () => undefined,
        });
        expect(code).toBe(75);
    });
});
