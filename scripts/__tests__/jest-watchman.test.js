const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const configs = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
})
    .split('\n')
    .filter(file => /(?:^|\/)jest\.config\.[cm]?[jt]s$/.test(file) && fs.existsSync(path.join(ROOT, file)));

describe('jest in a worktree', () => {
    it('finds the configs', () => expect(configs.length).toBeGreaterThan(50));

    it.each(configs)('%s finds its tests without watchman', file => {
        expect(fs.readFileSync(path.join(ROOT, file), 'utf8')).toMatch(/^ {4}watchman: false,$/m);
    });
});
