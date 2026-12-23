const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT = path.resolve(__dirname, '../../docs/config/skills/dou-ship/references/pr-assets.mjs');
const E2E_SCRIPT = path.resolve(__dirname, '../../apps/web-e2e/scripts/pr-verification.mjs');
const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64'
);

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const run = (cwd, ...args) => {
    try {
        return { code: 0, out: execFileSync('node', [SCRIPT, ...args], { cwd, encoding: 'utf8', stdio: 'pipe' }) };
    } catch (error) {
        return { code: error.status, out: `${error.stdout}${error.stderr}` };
    }
};

const setup = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-assets-test-'));
    const bare = path.join(dir, 'remote.git');
    const work = path.join(dir, 'work');
    sh(dir, 'init', '--quiet', '--bare', bare);
    sh(dir, 'init', '--quiet', '-b', 'develop', work);
    sh(work, 'config', 'user.email', 'test@example.com');
    sh(work, 'config', 'user.name', 'test');
    fs.writeFileSync(path.join(work, 'README.md'), 'app\n');
    sh(work, 'add', 'README.md');
    sh(work, 'commit', '--quiet', '-m', 'init');
    sh(work, 'remote', 'add', 'origin', bare);
    sh(work, 'push', '--quiet', 'origin', 'develop');
    fs.writeFileSync(path.join(dir, 'home screen.png'), PNG);
    fs.writeFileSync(path.join(dir, 'room.png'), PNG);
    return { dir, bare, work };
};

describe('pr-assets', () => {
    it('puts each PR in its own folder of one orphan branch and leaves other branches alone', () => {
        const { dir, bare, work } = setup();
        const files = () => sh(bare, 'ls-tree', '-r', '--name-only', 'pr-evidence').split('\n');
        sh(work, 'push', '--quiet', 'origin', 'develop:refs/heads/pr-assets/some-design');
        const first = run(work, '--pr', '7', path.join(dir, 'home screen.png'));
        expect(first.code).toBe(0);
        expect(first.out).toContain('#pr-evidence/pr-7/home-screen.png');
        expect(() => sh(bare, 'merge-base', 'pr-evidence', 'develop')).toThrow();

        expect(run(work, '--pr', '7', path.join(dir, 'room.png')).code).toBe(0);
        expect(run(work, '--pr', '8', path.join(dir, 'room.png')).code).toBe(0);
        expect(files()).toEqual(['pr-7/home-screen.png', 'pr-7/room.png', 'pr-8/room.png']);

        expect(run(work, '--pr', '7', '--remove').out).toContain('deleted the images in pr-evidence/pr-7');
        expect(run(work, '--pr', '7', '--remove').out).toContain('no images in pr-evidence/pr-7');
        expect(files()).toEqual(['pr-8/room.png']);
        expect(sh(bare, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n')).toEqual([
            'develop',
            'pr-assets/some-design',
            'pr-evidence',
        ]);
        expect(sh(work, 'status', '--porcelain')).toBe('');
        expect(sh(work, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('develop');
    });

    it('--remove leaves the images CI published for the same PR', () => {
        const { dir, bare, work } = setup();
        const code = `import { pushImages } from ${JSON.stringify(E2E_SCRIPT)};
            const images = [{ name: 'web-e2e-a.png', source: ${JSON.stringify(path.join(dir, 'room.png'))} }];
            await pushImages({ pr: '7', images, remoteUrl: ${JSON.stringify(bare)} });`;
        execFileSync('node', ['--input-type=module', '-e', code]);
        expect(run(work, '--pr', '7', path.join(dir, 'room.png')).code).toBe(0);
        expect(run(work, '--pr', '7', '--remove').code).toBe(0);
        expect(sh(bare, 'ls-tree', '-r', '--name-only', 'pr-evidence')).toBe('pr-7/web-e2e-a.png');
    });

    it('builds raw GitHub URLs for a GitHub remote', () => {
        const code = `import { rawBase } from ${JSON.stringify(SCRIPT)};
            console.log(rawBase('git@github.com:o/r.git', 1140));`;
        const out = execFileSync('node', ['--input-type=module', '-e', code], { encoding: 'utf8' }).trim();
        expect(out).toBe('https://raw.githubusercontent.com/o/r/pr-evidence/pr-1140');
    });

    it('refuses a name CI would replace', () => {
        const { dir, work } = setup();
        const file = path.join(dir, 'web-e2e-home.png');
        fs.writeFileSync(file, PNG);
        expect(run(work, '--pr', '7', file).out).toContain('CI replaces web-e2e-* files');
    });

    it('accepts images only and needs a PR number', () => {
        const { dir, work } = setup();
        fs.writeFileSync(path.join(dir, 'notes.txt'), 'x');
        expect(run(work, '--pr', '7', path.join(dir, 'notes.txt')).out).toContain('only png');
        expect(run(work, path.join(dir, 'room.png')).out).toContain('--pr <number> is required');
    });
});
