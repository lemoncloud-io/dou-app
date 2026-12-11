const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { touchesApp } = require('../web-release/apps');
const { parseTag, parseRef, tagName, compareVersions, previousTag } = require('../web-release/tags');
const { parseSubject, parseLog, basisCommits, releaseType, planBump } = require('../web-release/commits');
const { checkProd, currentProd } = require('../web-release/guard');
const release = require('../web-release/release');
const { card } = require('../web-release/card');
const { main, parseArgs } = require('../web-release');

const VERSION_UPDATE = path.resolve(__dirname, '../version-update.js');

describe('web-release tags', () => {
    it.each([
        ['web-dev-v0.106.0', { app: 'web', env: 'dev', version: '0.106.0' }],
        ['web-prod-v0.106.0', { app: 'web', env: 'prod', version: '0.106.0' }],
        ['desktop-web-dev-v0.21.3', { app: 'desktop-web', env: 'dev', version: '0.21.3' }],
        ['block-kit-builder-prod-v1.2.0', { app: 'block-kit-builder', env: 'prod', version: '1.2.0' }],
    ])('reads app, env and version from %s', (tag, expected) => {
        expect(parseTag(tag)).toEqual({ tag, ...expected });
    });

    it.each([
        'desktop-dev',
        'desktop-prod',
        'desktop-studio-dev-v0.3.0',
        'cli-v1.0.0',
        'mobile-v1.2.0-45',
        'web-staging-v1.0.0',
        'web-dev-v1.0',
        'web-dev-v1.0.0-rc.1',
        'admin-prod-v1.0.0',
        '0.181.0',
    ])('rejects %s', tag => {
        expect(parseTag(tag)).toBeNull();
    });

    it('accepts only tag refs', () => {
        expect(parseRef('refs/tags/web-dev-v0.106.0').app).toBe('web');
        expect(() => parseRef('refs/heads/develop')).toThrow(/tag ref/);
        expect(() => parseRef('')).toThrow(/tag ref/);
        expect(() => parseRef('refs/tags/desktop-studio-dev-v0.3.0')).toThrow(/not a web release tag/);
    });

    it('compares versions numerically', () => {
        expect(compareVersions('0.10.0', '0.9.9')).toBe(1);
        expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
        expect(compareVersions('0.99.0', '1.0.0')).toBe(-1);
    });

    it('finds the previous tag of the same app and env by version, ignoring look-alikes', () => {
        const names = [
            'web-dev-v0.9.0',
            'web-dev-v0.10.0',
            'web-prod-v0.10.0',
            'desktop-web-dev-v0.11.0',
            'web-dev-v0.11.0',
        ];
        expect(previousTag(names, parseTag('web-dev-v0.11.0'))).toBe('web-dev-v0.10.0');
        expect(previousTag(names, parseTag('web-prod-v0.11.0'))).toBe('web-prod-v0.10.0');
        expect(previousTag(names, parseTag('web-dev-v0.9.0'))).toBeNull();
        expect(tagName('web', 'prod', '1.0.0')).toBe('web-prod-v1.0.0');
    });
});

describe('web-release prod guard', () => {
    const target = parseTag('web-prod-v0.106.0');
    const releases = [
        { tagName: 'web-prod-v0.105.0', isPrerelease: false, isDraft: false },
        { tagName: 'web-dev-v0.106.0', isPrerelease: true, isDraft: false },
        { tagName: 'desktop-web-prod-v0.200.0', isPrerelease: false, isDraft: false },
    ];
    const passing = {
        target,
        tagShas: { 'web-dev-v0.106.0': 'a'.repeat(40), 'web-prod-v0.106.0': 'a'.repeat(40) },
        devStatus: 'success',
        releases,
    };

    it('passes a prod tag on the dev tag commit after a successful dev deploy', () => {
        expect(checkProd(passing)).toMatchObject({ ok: true, failures: [], currentProd: 'web-prod-v0.105.0' });
    });

    it('stops when the paired dev tag does not exist', () => {
        const result = checkProd({ ...passing, tagShas: { 'web-prod-v0.106.0': 'a'.repeat(40) }, devStatus: null });
        expect(result.ok).toBe(false);
        expect(result.failures).toEqual(['paired dev tag web-dev-v0.106.0 does not exist']);
    });

    it('stops when the prod and dev tags point at different commits', () => {
        const result = checkProd({
            ...passing,
            tagShas: { 'web-dev-v0.106.0': 'a'.repeat(40), 'web-prod-v0.106.0': 'b'.repeat(40) },
        });
        expect(result.ok).toBe(false);
        expect(result.failures[0]).toMatch(/point at different commits/);
    });

    it.each([
        ['failure', /recorded as failure/],
        ['cancelled', /recorded as cancelled/],
        [null, /no dev release/],
    ])('stops when the dev deploy is %s', (devStatus, message) => {
        const result = checkProd({ ...passing, devStatus });
        expect(result.ok).toBe(false);
        expect(result.failures).toHaveLength(1);
        expect(result.failures[0]).toMatch(message);
    });

    it('stops a version lower than the current prod release', () => {
        const older = parseTag('web-prod-v0.104.0');
        const result = checkProd({
            ...passing,
            target: older,
            tagShas: { 'web-dev-v0.104.0': 'c'.repeat(40), 'web-prod-v0.104.0': 'c'.repeat(40) },
        });
        expect(result.ok).toBe(false);
        expect(result.failures[0]).toMatch(/lower than the current prod 0\.105\.0/);
    });

    it('lets a rollback go below the current prod release', () => {
        const older = parseTag('web-prod-v0.104.0');
        const result = checkProd({
            ...passing,
            target: older,
            rollback: true,
            tagShas: { 'web-dev-v0.104.0': 'c'.repeat(40), 'web-prod-v0.104.0': 'c'.repeat(40) },
        });
        expect(result).toMatchObject({ ok: true, failures: [] });
    });

    it('reads the current prod from full releases of the same app only', () => {
        expect(
            currentProd(
                [
                    ...releases,
                    { tagName: 'web-prod-v0.107.0', isPrerelease: true, isDraft: false },
                    { tagName: 'web-prod-v0.108.0', isPrerelease: false, isDraft: true },
                ],
                'web'
            ).tag
        ).toBe('web-prod-v0.105.0');
        expect(currentProd([], 'web')).toBeNull();
    });

    it('refuses to guard a dev tag', () => {
        expect(() => checkProd({ ...passing, target: parseTag('web-dev-v0.106.0') })).toThrow(/prod tags only/);
    });
});

describe('web-release commits', () => {
    const commit = (subject, files, body = '') => ({ sha: `${subject.length}`.padEnd(40, 'f'), subject, body, files });

    it('reads conventional subjects with several scopes and breaking marks', () => {
        expect(parseSubject('feat(block-kit,web): add x (#12)')).toEqual({
            type: 'feat',
            scopes: ['block-kit', 'web'],
            breaking: false,
            message: 'add x',
        });
        expect(parseSubject('fix(web)!: drop y').breaking).toBe(true);
        expect(parseSubject('refactor: z', 'BREAKING CHANGE: gone').breaking).toBe(true);
        expect(parseSubject('Update README').type).toBeNull();
    });

    it('parses git log output with files', () => {
        const output =
            '\x1eaaa\x1ffeat(web): a\x1fbody line\x1f\n\napps/web/src/a.ts\nlibs/x/y.ts\n\x1ebbb\x1ffix: b\x1f\x1f\n\napps/mobile/z.ts\n';
        expect(parseLog(output)).toEqual([
            { sha: 'aaa', subject: 'feat(web): a', body: 'body line', files: ['apps/web/src/a.ts', 'libs/x/y.ts'] },
            { sha: 'bbb', subject: 'fix: b', body: '', files: ['apps/mobile/z.ts'] },
        ]);
    });

    it('counts commits that touch the app deploy paths', () => {
        expect(touchesApp('web', ['apps/web/src/main.tsx'])).toBe(true);
        expect(touchesApp('web', ['apps/web/tsconfig.app.json'])).toBe(true);
        expect(touchesApp('web', ['libs/data/src/a.ts'])).toBe(true);
        expect(touchesApp('web', ['apps/web/package.json', 'apps/web/README.md'])).toBe(false);
        expect(touchesApp('web', ['apps/desktop-web/src/a.ts'])).toBe(false);
        expect(touchesApp('desktop-web', ['apps/web/src/a.ts'])).toBe(false);
        expect(touchesApp('block-kit-builder', ['scripts/noindex-dev-build.mjs'])).toBe(true);
    });

    it('picks the bump level from counted commits scoped to the app', () => {
        const commits = [
            commit('fix(web): a', ['apps/web/src/a.ts']),
            commit('feat(desktop-web): b', ['libs/shared/b.ts']),
            commit('feat(mobile): c', ['apps/mobile/src/c.ts']),
        ];
        const basis = basisCommits('web', commits);
        expect(basis.map(item => item.subject)).toEqual(['fix(web): a', 'feat(desktop-web): b']);
        expect(releaseType('web', basis)).toBe('patch');
        expect(releaseType('desktop-web', basisCommits('desktop-web', commits))).toBe('minor');
        expect(releaseType('web', basisCommits('web', [commit('feat: x', ['libs/a.ts'])]))).toBe('minor');
        expect(releaseType('web', basisCommits('web', [commit('feat(web)!: x', ['apps/web/src/a.ts'])]))).toBe('major');
        expect(releaseType('web', [])).toBeNull();
    });

    it('plans no bump when nothing counts, and honours an explicit level', () => {
        const none = planBump({ app: 'web', version: '0.106.0', commits: [commit('docs: x', ['docs/adr/x.md'])] });
        expect(none).toMatchObject({ newVersion: null, level: null, basis: [] });
        const commits = [commit('fix(web): a', ['apps/web/src/a.ts'])];
        expect(planBump({ app: 'web', version: '0.106.0', commits })).toMatchObject({
            newVersion: '0.106.1',
            level: 'patch',
        });
        expect(planBump({ app: 'web', version: '0.106.0', commits, bump: 'minor' })).toMatchObject({
            newVersion: '0.107.0',
            level: 'minor',
            proposed: 'patch',
        });
        expect(() => planBump({ app: 'web', version: '0.106.0', commits, bump: 'huge' })).toThrow(/bump must be/);
    });
});

describe('web-release release body', () => {
    const target = parseTag('web-dev-v0.106.0');
    const row = release.deployRow({
        deployedAt: '2026-12-11T01:00:00Z',
        kind: 'cut (scheduled)',
        actor: 'github-actions',
        runUrl: 'https://github.com/o/r/actions/runs/1',
        sha: 'a'.repeat(40),
        status: 'success',
    });

    it('titles dev and prod releases', () => {
        expect(release.releaseTitle(target)).toBe('DoU Web 0.106.0 (dev)');
        expect(release.releaseTitle(parseTag('web-prod-v0.106.0'))).toBe('DoU Web 0.106.0');
        expect(release.releaseTitle(parseTag('block-kit-builder-dev-v0.2.0'))).toBe(
            'DoU Block Kit Builder 0.2.0 (dev)'
        );
    });

    it('writes status, deploy row, notes and compare link', () => {
        const body = release.releaseBody({
            target,
            repo: 'o/r',
            row,
            status: 'success',
            previousTag: 'web-dev-v0.105.0',
            basis: [{ sha: 'b'.repeat(40), subject: 'fix(web): a' }],
        });
        expect(release.parseStatus(body)).toBe('success');
        expect(body).toContain(row);
        expect(body).toContain(`- fix(web): a ([bbbbbbbbb](https://github.com/o/r/commit/${'b'.repeat(40)}))`);
        expect(body).toContain('https://github.com/o/r/compare/web-dev-v0.105.0...web-dev-v0.106.0');
        expect(body).not.toContain('## Dev release');
    });

    it('links the paired dev release from a prod release', () => {
        const body = release.releaseBody({
            target: parseTag('web-prod-v0.106.0'),
            repo: 'o/r',
            row,
            status: 'failure',
            previousTag: null,
            basis: [],
            devReleaseUrl: 'https://github.com/o/r/releases/tag/web-dev-v0.106.0',
        });
        expect(release.parseStatus(body)).toBe('failure');
        expect(body).toContain('[web-dev-v0.106.0](https://github.com/o/r/releases/tag/web-dev-v0.106.0)');
        expect(body).toContain('No earlier prod tag for web.');
    });

    it('adds a row and moves the status on a redeploy', () => {
        const first = release.releaseBody({
            target,
            repo: 'o/r',
            row,
            status: 'failure',
            previousTag: null,
            basis: [],
        });
        const again = release.deployRow({
            deployedAt: '2026-12-11T02:00:00Z',
            kind: 'redeploy',
            actor: 'someone',
            runUrl: 'https://github.com/o/r/actions/runs/2',
            sha: 'a'.repeat(40),
            status: 'success',
        });
        const updated = release.appendDeploy(first, { row: again, status: 'success' });
        expect(release.parseStatus(updated)).toBe('success');
        const lines = updated.split('\n');
        expect(lines.indexOf(again)).toBe(lines.indexOf(row) + 1);
        expect(release.appendDeploy('hand-written body', { row: again, status: 'success' })).toContain(again);
    });

    it('caps the notes and points at the compare link', () => {
        const basis = Array.from({ length: release.NOTES_LIMIT + 5 }, (_, i) => ({
            sha: String(i).padStart(40, '0'),
            subject: `fix(web): change ${i}`,
        }));
        const body = release.releaseBody({ target, repo: 'o/r', row, status: 'success', previousTag: null, basis });
        expect(body.match(/^- fix\(web\)/gm)).toHaveLength(release.NOTES_LIMIT);
        expect(body).toContain('…and 5 more; see the compare link below.');
    });

    it('appends to a body saved with CRLF line endings', () => {
        const first = release.releaseBody({
            target,
            repo: 'o/r',
            row,
            status: 'failure',
            previousTag: null,
            basis: [],
        });
        const again = row.replace('cut (scheduled)', 'redeploy');
        const updated = release.appendDeploy(first.replace(/\n/g, '\r\n'), { row: again, status: 'success' });
        const lines = updated.split('\n');
        expect(lines.filter(line => line === release.statusMarker('success'))).toHaveLength(1);
        expect(lines.indexOf(again)).toBe(lines.indexOf(row) + 1);
        expect(release.parseStatus(first.replace(/\n/g, '\r\n'))).toBe('failure');
    });

    it('treats an unknown status as a failure', () => {
        expect(release.parseStatus(release.statusMarker('success'))).toBe('success');
        expect(
            release.deployRow({
                deployedAt: 't',
                kind: 'k',
                actor: 'a',
                runUrl: 'u',
                sha: 'a'.repeat(40),
                status: 'skipped',
            })
        ).toMatch(/\| failure \|$/);
        expect(release.parseStatus('no marker')).toBeNull();
    });

    it('round-trips the cut tag message and names the deploy kind', () => {
        const message = release.tagMessage({
            app: 'web',
            env: 'dev',
            version: '0.106.0',
            trigger: 'scheduled',
            actor: 'bot',
        });
        expect(release.parseTagMessage(message)).toEqual({ trigger: 'scheduled', by: 'bot' });
        expect(() =>
            release.tagMessage({ app: 'web', env: 'dev', version: '1.0.0', trigger: 'push', actor: 'x' })
        ).toThrow();
        expect(release.deployKind({ event: 'push', tagTrigger: 'manual' })).toBe('cut (manual)');
        expect(release.deployKind({ event: 'push', tagTrigger: null })).toBe('tag push');
        expect(release.deployKind({ event: 'workflow_dispatch', rollback: true })).toBe('rollback');
        expect(release.deployKind({ event: 'workflow_dispatch', rollback: false })).toBe('redeploy');
    });

    it('builds a channel card', () => {
        const blocks = card({
            target: parseTag('web-prod-v0.106.0'),
            status: 'failure',
            kind: 'rollback',
            actor: 'someone',
            sha: 'a'.repeat(40),
            repo: 'o/r',
            runUrl: 'https://run',
            releaseUrl: 'https://release',
        });
        const text = JSON.stringify(blocks);
        expect(blocks[0].text.text).toBe(':x: DoU 웹 PROD 배포 실패');
        expect(text).toContain('https://dou.chatic.io/');
        expect(text).toContain('롤백 by *someone*');
        expect(text).toContain('<https://release|`web-prod-v0.106.0`>');
    });
});

describe('web-release command', () => {
    const fakeDeps = ({ tags = {}, releases = {}, messages = {}, merged = null } = {}) => {
        const calls = [];
        return {
            calls,
            git: args => {
                calls.push(['git', ...args]);
                if (args[0] === 'rev-parse') {
                    return tags[args[3].replace(/^refs\/tags\//, '').replace(/\^\{commit\}$/, '')] || null;
                }
                if (args[0] === 'tag') {
                    const pool = args.includes('--merged') ? merged || Object.keys(tags) : Object.keys(tags);
                    return pool.join('\n');
                }
                if (args[0] === 'for-each-ref') return messages[args[2].replace('refs/tags/', '')] || '';
                if (args[0] === 'log') return '';
                return '';
            },
            gh: args => {
                calls.push(['gh', ...args]);
                if (args[1] === 'view') return releases[args[2]] ? JSON.stringify(releases[args[2]]) : null;
                if (args[1] === 'list') {
                    return JSON.stringify(
                        Object.entries(releases).map(([tagName, value]) => ({
                            tagName,
                            isPrerelease: value.isPrerelease,
                            isDraft: false,
                        }))
                    );
                }
                return '';
            },
        };
    };

    const capture = (argv, deps) => {
        const out = [];
        const code = main(argv, deps, text => out.push(text));
        return { code, out: out.join('\n') };
    };

    it('parses flag pairs', () => {
        expect(parseArgs(['guard', '--tag', 'web-prod-v1.0.0', '--rollback', 'true'])).toEqual({
            command: 'guard',
            options: { tag: 'web-prod-v1.0.0', rollback: 'true' },
        });
    });

    it('resolves outputs from a tag ref and refuses a branch ref', () => {
        const { out } = capture(['resolve', '--ref', 'refs/tags/desktop-web-prod-v0.21.3'], fakeDeps());
        expect(out).toBe(
            [
                'app=desktop-web',
                'env=prod',
                'version=0.21.3',
                'tag=desktop-web-prod-v0.21.3',
                'prefix=WEB',
                'stage=PROD',
            ].join('\n')
        );
        expect(() => capture(['resolve', '--ref', 'refs/heads/develop'], fakeDeps())).toThrow(/tag ref/);
    });

    it('reads the latest dev tag among those merged into the given ref', () => {
        const deps = fakeDeps({
            tags: { 'web-dev-v1.0.0': 'a', 'web-dev-v1.0.1': 'b', 'web-dev-v0.9.0': 'c' },
            merged: ['web-dev-v0.9.0', 'web-dev-v1.0.0'],
        });
        expect(capture(['latest-tag', '--app', 'web', '--env', 'dev', '--merged', 'HEAD'], deps).out).toBe(
            'web-dev-v1.0.0'
        );
        expect(deps.calls[0]).toEqual(['git', 'tag', '--list', '--merged', 'HEAD', 'web-dev-v*']);
        expect(capture(['latest-tag', '--app', 'web', '--env', 'dev'], deps).out).toBe('web-dev-v1.0.1');
    });

    it('fails the guard step with the reasons', () => {
        const deps = fakeDeps({
            tags: { 'web-dev-v1.0.0': 'a'.repeat(40), 'web-prod-v1.0.0': 'b'.repeat(40) },
            releases: { 'web-dev-v1.0.0': { body: release.statusMarker('success'), url: 'u', isPrerelease: true } },
        });
        const { code, out } = capture(['guard', '--tag', 'web-prod-v1.0.0'], deps);
        expect(code).toBe(1);
        expect(out).toMatch(/different commits/);
    });

    it('passes the guard when the dev release succeeded on the same commit', () => {
        const deps = fakeDeps({
            tags: { 'web-dev-v1.0.0': 'a'.repeat(40), 'web-prod-v1.0.0': 'a'.repeat(40) },
            releases: { 'web-dev-v1.0.0': { body: release.statusMarker('success'), url: 'u', isPrerelease: true } },
        });
        expect(capture(['guard', '--tag', 'web-prod-v1.0.0'], deps).code).toBe(0);
    });

    const releaseArgs = (tag, status, event = 'push') => [
        'release',
        '--tag',
        tag,
        '--status',
        status,
        '--event',
        event,
        '--actor',
        'runner',
        '--sha',
        'a'.repeat(40),
        '--repo',
        'o/r',
        '--run-url',
        'https://run',
    ];

    it('creates a dev pre-release that never takes Latest, crediting the cut', () => {
        const deps = fakeDeps({
            tags: { 'web-dev-v1.0.0': 'a'.repeat(40) },
            messages: {
                'web-dev-v1.0.0': release.tagMessage({
                    app: 'web',
                    env: 'dev',
                    version: '1.0.0',
                    trigger: 'manual',
                    actor: 'alice',
                }),
            },
        });
        const { out } = capture(releaseArgs('web-dev-v1.0.0', 'success'), deps);
        const create = deps.calls.find(call => call[0] === 'gh' && call[2] === 'create');
        expect(create).toEqual(
            expect.arrayContaining([
                'web-dev-v1.0.0',
                '--verify-tag',
                'DoU Web 1.0.0 (dev)',
                '--prerelease=true',
                '--latest=false',
            ])
        );
        expect(out).toContain('kind=cut (manual)');
        expect(out).toContain('actor=alice');
    });

    it('keeps a failed first prod deploy out of the full releases, and edits on a rerun', () => {
        const failed = fakeDeps({ tags: { 'web-prod-v1.0.0': 'a'.repeat(40) } });
        capture(releaseArgs('web-prod-v1.0.0', 'failure'), failed);
        expect(failed.calls.find(call => call[2] === 'create')).toContain('--prerelease=true');

        const rerun = fakeDeps({
            tags: { 'web-prod-v1.0.0': 'a'.repeat(40) },
            releases: { 'web-prod-v1.0.0': { body: release.statusMarker('failure'), url: 'u', isPrerelease: true } },
        });
        const { out } = capture(releaseArgs('web-prod-v1.0.0', 'success', 'workflow_dispatch'), rerun);
        const edit = rerun.calls.find(call => call[2] === 'edit');
        expect(edit).toEqual(expect.arrayContaining(['web-prod-v1.0.0', '--prerelease=false', '--latest=false']));
        expect(out).toContain('kind=redeploy');
        expect(out).toContain('actor=runner');
    });

    it('does not demote a full prod release when a later redeploy fails', () => {
        const deps = fakeDeps({
            tags: { 'web-prod-v1.0.0': 'a'.repeat(40) },
            releases: { 'web-prod-v1.0.0': { body: release.statusMarker('success'), url: 'u', isPrerelease: false } },
        });
        capture(releaseArgs('web-prod-v1.0.0', 'failure', 'workflow_dispatch'), deps);
        expect(deps.calls.find(call => call[2] === 'edit')).toContain('--prerelease=false');
    });
});

describe('version-update.js --since', () => {
    let repo;
    const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
    const write = (file, text) => {
        fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
        fs.writeFileSync(path.join(repo, file), text);
    };
    const commit = (subject, file) => {
        write(file, `${subject}\n`);
        git('add', '-A');
        git('commit', '-q', '-m', subject);
    };
    const bump = (...args) =>
        execFileSync('node', [VERSION_UPDATE, ...args], {
            cwd: repo,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
        });

    beforeEach(() => {
        repo = fs.mkdtempSync(path.join(os.tmpdir(), 'web-release-'));
        git('init', '-q', '-b', 'develop');
        git('config', 'user.email', 'test@example.com');
        git('config', 'user.name', 'test');
        write('apps/web/package.json', JSON.stringify({ name: '@chatic/web', version: '0.106.0' }, null, 2));
        write(
            'apps/block-kit-builder/package.json',
            JSON.stringify({ name: '@chatic/block-kit-builder', version: '0.1.0' }, null, 2)
        );
        write('package.json', JSON.stringify({ name: 'root', version: '0.187.0' }, null, 2));
        git('add', '-A');
        git('commit', '-q', '-m', 'chore: init');
        git('tag', 'web-dev-v0.106.0');
        git('tag', 'block-kit-builder-dev-v0.1.0');
    });

    afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

    it('bumps one app from the commits since its last dev tag and writes the basis', () => {
        commit('feat(web): new screen', 'apps/web/src/screen.tsx');
        commit('fix(mobile): native only', 'apps/mobile/src/x.ts');
        const output = path.join(repo, 'plan.json');
        const stdout = bump('--since', 'web-dev-v0.106.0', '--output', output, 'web');
        const plan = JSON.parse(fs.readFileSync(output, 'utf8'));
        expect(plan).toMatchObject({
            since: 'web-dev-v0.106.0',
            oldVersion: '0.106.0',
            newVersion: '0.107.0',
            level: 'minor',
        });
        expect(plan.basis.map(item => item.subject)).toEqual(['feat(web): new screen']);
        expect(stdout).toContain('feat(web): new screen');
        expect(JSON.parse(fs.readFileSync(path.join(repo, 'apps/web/package.json'), 'utf8')).version).toBe('0.107.0');
        expect(JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version).toBe('0.187.0');
        expect(fs.existsSync(path.join(repo, 'CHANGELOG.md'))).toBe(false);
    });

    it('leaves the version alone when nothing since the tag touches the app', () => {
        commit('feat(web): docs only', 'apps/web/README.md');
        const output = path.join(repo, 'plan.json');
        bump('--since', 'web-dev-v0.106.0', '--bump', 'minor', '--output', output, 'web');
        expect(JSON.parse(fs.readFileSync(output, 'utf8'))).toMatchObject({ newVersion: null, basis: [] });
        expect(JSON.parse(fs.readFileSync(path.join(repo, 'apps/web/package.json'), 'utf8')).version).toBe('0.106.0');
    });

    it('bumps block-kit-builder and keeps its four-space indent', () => {
        const file = path.join(repo, 'apps/block-kit-builder/package.json');
        fs.writeFileSync(file, JSON.stringify({ name: '@chatic/block-kit-builder', version: '0.1.0' }, null, 4) + '\n');
        commit('fix(block-kit-builder): x', 'apps/block-kit-builder/src/a.tsx');
        bump('--since', 'block-kit-builder-dev-v0.1.0', 'block-kit-builder');
        expect(fs.readFileSync(file, 'utf8')).toBe(
            JSON.stringify({ name: '@chatic/block-kit-builder', version: '0.1.1' }, null, 4) + '\n'
        );
    });

    it('bumps past a higher dev tag that develop does not contain', () => {
        git('tag', 'web-dev-v0.106.1', git('commit-tree', '-m', 'hotfix', 'HEAD^{tree}'));
        commit('fix(web): a', 'apps/web/src/a.ts');
        const output = path.join(repo, 'plan.json');
        bump('--since', 'web-dev-v0.106.0', '--output', output, 'web');
        expect(JSON.parse(fs.readFileSync(output, 'utf8'))).toMatchObject({
            oldVersion: '0.106.1',
            newVersion: '0.106.2',
        });
    });

    it('refuses more than one app', () => {
        expect(() => bump('--since', 'web-dev-v0.106.0', 'web', 'desktop-web')).toThrow();
    });
});

describe('product release tags and guard (cli)', () => {
    const SHA = 'a'.repeat(40);
    const marker = status => `Notes.\n\n<!-- release-cli status=${status} -->`;
    const releaseRows = {
        'cli-dev-v0.3.0': { body: marker('success'), url: 'u', isPrerelease: true },
        'cli-prod-v0.3.0': { body: marker('success'), url: 'u', isPrerelease: false },
        'cli-dev-v0.4.0': { body: marker('success'), url: 'u', isPrerelease: true },
        'cli-v0.9.0': { body: '', url: 'u', isPrerelease: false },
        cli: { body: '', url: 'u', isPrerelease: false },
        'web-prod-v9.0.0': { body: '', url: 'u', isPrerelease: false },
    };
    const fakeDeps = ({ tags, releases = releaseRows }) => ({
        git: args =>
            args[0] === 'rev-parse'
                ? tags[args[3].replace(/^refs\/tags\//, '').replace(/\^\{commit\}$/, '')] || null
                : '',
        gh: args => {
            if (args[1] === 'view') return releases[args[2]] ? JSON.stringify(releases[args[2]]) : null;
            if (args[1] === 'list') {
                return JSON.stringify(
                    Object.entries(releases).map(([tagName, value]) => ({
                        tagName,
                        isPrerelease: value.isPrerelease,
                        isDraft: false,
                    }))
                );
            }
            return '';
        },
    });
    const runGuard = (tag, deps) => {
        const out = [];
        const code = main(
            ['guard', '--tag', tag, '--product', 'cli', '--marker', 'release-cli', '--strict', 'true'],
            deps,
            text => out.push(text)
        );
        return { code, out: out.join('\n') };
    };

    it.each([
        ['refs/tags/cli-dev-v1.2.3', 'env=dev\nversion=1.2.3\ntag=cli-dev-v1.2.3'],
        ['refs/tags/cli-prod-v1.2.3', 'env=prod\nversion=1.2.3\ntag=cli-prod-v1.2.3'],
    ])('reads env and version from %s', (ref, expected) => {
        const out = [];
        expect(main(['product-tag', '--ref', ref, '--product', 'cli'], {}, text => out.push(text))).toBe(0);
        expect(out.join('\n')).toBe(expected);
    });

    it.each([
        'refs/tags/cli-v1.2.3',
        'refs/tags/cli',
        'refs/tags/cli-dev-v1.2',
        'refs/tags/cli-staging-v1.2.3',
        'refs/tags/web-dev-v1.2.3',
        'refs/heads/develop',
    ])('rejects %s', ref => {
        expect(() => main(['product-tag', '--ref', ref, '--product', 'cli'], {}, text => text)).toThrow(
            /tag ref|not a cli release tag/
        );
    });

    it('keeps web tags apart from product tags', () => {
        expect(parseTag('cli-dev-v1.2.3')).toBeNull();
        expect(parseTag('web-dev-v1.2.3', 'cli')).toBeNull();
        expect(parseTag('cli-prod-v1.2.3', 'cli')).toEqual({
            tag: 'cli-prod-v1.2.3',
            app: 'cli',
            env: 'prod',
            version: '1.2.3',
        });
    });

    it('reads the status marker of the named workflow only', () => {
        expect(release.parseStatus(marker('success'), 'release-cli')).toBe('success');
        expect(release.parseStatus(marker('success'))).toBeNull();
        expect(release.parseStatus(release.statusMarker('success'), 'release-cli')).toBeNull();
    });

    it('passes a prod tag on the dev tag commit after a successful dev run', () => {
        const { code, out } = runGuard(
            'cli-prod-v0.4.0',
            fakeDeps({ tags: { 'cli-dev-v0.4.0': SHA, 'cli-prod-v0.4.0': SHA } })
        );
        expect(out).toMatch(/Guard passed/);
        expect(code).toBe(0);
    });

    it('stops when the paired dev tag does not exist', () => {
        const { code, out } = runGuard('cli-prod-v0.5.0', fakeDeps({ tags: { 'cli-prod-v0.5.0': SHA } }));
        expect(code).toBe(1);
        expect(out).toMatch(/paired dev tag cli-dev-v0\.5\.0 does not exist/);
    });

    it('stops when the two tags point at different commits', () => {
        const deps = fakeDeps({ tags: { 'cli-dev-v0.4.0': SHA, 'cli-prod-v0.4.0': 'b'.repeat(40) } });
        const { code, out } = runGuard('cli-prod-v0.4.0', deps);
        expect(code).toBe(1);
        expect(out).toMatch(/point at different commits/);
    });

    it.each([
        ['failure', { body: marker('failure'), url: 'u', isPrerelease: true }, /recorded as failure/],
        ['without a marker', { body: 'Notes only.', url: 'u', isPrerelease: true }, /no dev release/],
        ['missing', undefined, /no dev release/],
    ])('stops when the dev release is %s', (_label, devRelease, message) => {
        const releases = { ...releaseRows, 'cli-dev-v0.4.0': devRelease };
        if (!devRelease) delete releases['cli-dev-v0.4.0'];
        const deps = fakeDeps({ tags: { 'cli-dev-v0.4.0': SHA, 'cli-prod-v0.4.0': SHA }, releases });
        const { code, out } = runGuard('cli-prod-v0.4.0', deps);
        expect(code).toBe(1);
        expect(out).toMatch(message);
    });

    it('stops a version lower than the current prod', () => {
        const releases = {
            ...releaseRows,
            'cli-prod-v0.4.0': { body: marker('success'), url: 'u', isPrerelease: false },
            'cli-dev-v0.3.1': { body: marker('success'), url: 'u', isPrerelease: true },
        };
        const deps = fakeDeps({ tags: { 'cli-dev-v0.3.1': SHA, 'cli-prod-v0.3.1': SHA }, releases });
        const { code, out } = runGuard('cli-prod-v0.3.1', deps);
        expect(code).toBe(1);
        expect(out).toMatch(/0\.3\.1 is not higher than the current prod 0\.4\.0 \(cli-prod-v0\.4\.0\)/);
    });

    it('stops a rerun of the current prod version', () => {
        const deps = fakeDeps({ tags: { 'cli-dev-v0.3.0': SHA, 'cli-prod-v0.3.0': SHA } });
        const { code, out } = runGuard('cli-prod-v0.3.0', deps);
        expect(code).toBe(1);
        expect(out).toMatch(/0\.3\.0 is not higher than the current prod 0\.3\.0/);
    });

    it('compares against prod tags of the product only, not the old or rolling tags', () => {
        expect(
            currentProd(
                Object.entries(releaseRows).map(([tagName, value]) => ({ tagName, ...value })),
                'cli',
                'cli'
            ).tag
        ).toBe('cli-prod-v0.3.0');
    });

    it('lets a rollback through only when the guard is not strict', () => {
        const target = parseTag('cli-prod-v0.2.0', 'cli');
        const base = {
            target,
            product: 'cli',
            rollback: true,
            tagShas: { 'cli-dev-v0.2.0': SHA, 'cli-prod-v0.2.0': SHA },
            devStatus: 'success',
            releases: [{ tagName: 'cli-prod-v0.3.0', isPrerelease: false, isDraft: false }],
        };
        expect(checkProd(base).ok).toBe(true);
        expect(checkProd({ ...base, strict: true }).ok).toBe(false);
    });
});

describe('product release tags and guard (desktop-studio)', () => {
    const SHA = 'a'.repeat(40);
    const marker = status => `<!-- desktop-studio-release status=${status} -->\nDoU Studio for the dev stage.`;
    const releaseRows = {
        'desktop-studio-dev-v0.2.0': { body: marker('success'), url: 'u', isPrerelease: true },
        'desktop-studio-prod-v0.2.0': { body: marker('success'), url: 'u', isPrerelease: false },
        'desktop-studio-dev-v0.3.0': { body: marker('success'), url: 'u', isPrerelease: true },
        'dou-studio-prod-v0.9.0': { body: '', url: 'u', isPrerelease: false },
        'desktop-studio-prod-updates': { body: '', url: 'u', isPrerelease: false },
    };
    const fakeDeps = ({ tags, releases = releaseRows }) => ({
        git: args =>
            args[0] === 'rev-parse'
                ? tags[args[3].replace(/^refs\/tags\//, '').replace(/\^\{commit\}$/, '')] || null
                : '',
        gh: args => {
            if (args[1] === 'view') return releases[args[2]] ? JSON.stringify(releases[args[2]]) : null;
            if (args[1] === 'list') {
                return JSON.stringify(
                    Object.entries(releases).map(([tagName, value]) => ({
                        tagName,
                        isPrerelease: value.isPrerelease,
                        isDraft: false,
                    }))
                );
            }
            return '';
        },
    });
    const runGuard = (tag, deps) => {
        const out = [];
        const argv = ['guard', '--tag', tag, '--product', 'desktop-studio'];
        const code = main([...argv, '--marker', 'desktop-studio-release', '--strict', 'true'], deps, text =>
            out.push(text)
        );
        return { code, out: out.join('\n') };
    };
    const productTag = ref => {
        const out = [];
        main(['product-tag', '--ref', ref, '--product', 'desktop-studio'], {}, text => out.push(text));
        return out.join('\n');
    };
    const devRelease = body => ({ body, url: 'u', isPrerelease: true });
    const pair = (version, prodSha = SHA) => ({
        [`desktop-studio-dev-v${version}`]: SHA,
        [`desktop-studio-prod-v${version}`]: prodSha,
    });

    it.each([
        ['refs/tags/desktop-studio-dev-v0.3.0', 'env=dev\nversion=0.3.0\ntag=desktop-studio-dev-v0.3.0'],
        ['refs/tags/desktop-studio-prod-v1.2.3', 'env=prod\nversion=1.2.3\ntag=desktop-studio-prod-v1.2.3'],
    ])('reads env and version from %s', (ref, expected) => {
        expect(productTag(ref)).toBe(expected);
    });

    it.each([
        'refs/tags/dou-studio-dev-v0.3.0',
        'refs/tags/dou-studio-prod-v0.3.0',
        'refs/tags/desktop-studio-dev-updates',
        'refs/tags/desktop-studio-v0.3.0',
        'refs/tags/desktop-studio-prod-v0.3',
    ])('rejects %s', ref => {
        expect(() => productTag(ref)).toThrow(/not a desktop-studio release tag/);
    });

    it('passes a prod tag on the dev tag commit above the current prod', () => {
        const { code, out } = runGuard('desktop-studio-prod-v0.3.0', fakeDeps({ tags: pair('0.3.0') }));
        expect(out).toMatch(/Guard passed/);
        expect(code).toBe(0);
    });

    it.each([
        [
            'the paired dev tag is missing',
            '0.4.0',
            { 'desktop-studio-prod-v0.4.0': SHA },
            releaseRows,
            /paired dev tag desktop-studio-dev-v0\.4\.0 does not exist/,
        ],
        ['the tags are on different commits', '0.3.0', pair('0.3.0', 'b'.repeat(40)), releaseRows, /different commits/],
        [
            'the dev run failed',
            '0.3.0',
            pair('0.3.0'),
            { ...releaseRows, 'desktop-studio-dev-v0.3.0': devRelease(marker('failure')) },
            /recorded as failure/,
        ],
        [
            'the dev release has only the web-release marker',
            '0.3.0',
            pair('0.3.0'),
            { ...releaseRows, 'desktop-studio-dev-v0.3.0': devRelease('<!-- web-release status=success -->') },
            /no dev release/,
        ],
        [
            'the version is lower than the current prod',
            '0.1.5',
            pair('0.1.5'),
            { ...releaseRows, 'desktop-studio-dev-v0.1.5': devRelease(marker('success')) },
            /0\.1\.5 is not higher than the current prod 0\.2\.0 \(desktop-studio-prod-v0\.2\.0\)/,
        ],
        ['the version reruns the current prod', '0.2.0', pair('0.2.0'), releaseRows, /0\.2\.0 is not higher/],
    ])('stops when %s', (_label, version, tags, releases, message) => {
        const { code, out } = runGuard(`desktop-studio-prod-v${version}`, fakeDeps({ tags, releases }));
        expect(code).toBe(1);
        expect(out).toMatch(message);
    });
});
