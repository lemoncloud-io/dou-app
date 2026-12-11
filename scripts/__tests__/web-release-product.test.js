const { parseProductTag } = require('../web-release/tags');
const { checkProd } = require('../web-release/guard');
const release = require('../web-release/release');
const { main } = require('../web-release');

const PRODUCT = 'desktop-studio';
const MARKER = 'desktop-studio-release';
const parse = name => parseProductTag(name, PRODUCT);

describe('product release tags', () => {
    it.each([
        ['desktop-studio-dev-v0.3.0', 'dev', '0.3.0'],
        ['desktop-studio-prod-v1.2.3', 'prod', '1.2.3'],
    ])('reads %s', (tag, env, version) => {
        expect(parse(tag)).toEqual({ tag, app: PRODUCT, env, version });
    });

    it.each([
        'dou-studio-dev-v0.3.0',
        'dou-studio-prod-v0.3.0',
        'desktop-studio-dev-updates',
        'desktop-studio-prod-updates',
        'desktop-studio-v0.3.0',
        'desktop-studio-prod-v0.3',
        'desktop-studio-stage-v0.3.0',
        'web-prod-v0.3.0',
        '',
    ])('rejects %s', tag => {
        expect(parse(tag)).toBeNull();
    });

    it('refuses a product name that is not a plain slug', () => {
        expect(() => parseProductTag('x-dev-v1.0.0', 'a.*')).toThrow(/not a product name/);
    });

    it('reads and writes the status marker of a product', () => {
        const body = `${release.statusMarker('success', MARKER)}\nDoU Studio for the dev stage.`;
        expect(body.startsWith('<!-- desktop-studio-release status=success -->')).toBe(true);
        expect(release.parseStatus(body, MARKER)).toBe('success');
        expect(release.parseStatus(body)).toBeNull();
        expect(release.parseStatus('<!-- web-release status=success -->', MARKER)).toBeNull();
    });
});

describe('product prod guard', () => {
    const sha = c => c.repeat(40);
    const releases = [
        { tagName: 'desktop-studio-prod-v0.2.0', isPrerelease: false, isDraft: false },
        { tagName: 'desktop-studio-dev-v0.3.0', isPrerelease: true, isDraft: false },
        { tagName: 'dou-studio-prod-v0.9.0', isPrerelease: false, isDraft: false },
        { tagName: 'web-prod-v9.0.0', isPrerelease: false, isDraft: false },
    ];
    const passing = {
        target: parse('desktop-studio-prod-v0.3.0'),
        tagShas: { 'desktop-studio-dev-v0.3.0': sha('a'), 'desktop-studio-prod-v0.3.0': sha('a') },
        devStatus: 'success',
        releases,
        parse,
        strict: true,
    };

    it('passes a prod tag on the dev tag commit above the current prod', () => {
        expect(checkProd(passing)).toMatchObject({ ok: true, failures: [], currentProd: 'desktop-studio-prod-v0.2.0' });
    });

    it('stops when the paired dev tag does not exist', () => {
        const result = checkProd({ ...passing, tagShas: { 'desktop-studio-prod-v0.3.0': sha('a') }, devStatus: null });
        expect(result.failures).toEqual(['paired dev tag desktop-studio-dev-v0.3.0 does not exist']);
    });

    it('stops when the two tags point at different commits', () => {
        const result = checkProd({
            ...passing,
            tagShas: { 'desktop-studio-dev-v0.3.0': sha('a'), 'desktop-studio-prod-v0.3.0': sha('b') },
        });
        expect(result.ok).toBe(false);
        expect(result.failures[0]).toMatch(/point at different commits/);
    });

    it.each([
        ['failure', /recorded as failure/],
        [null, /no dev release/],
    ])('stops when the dev run is %s', (devStatus, message) => {
        const result = checkProd({ ...passing, devStatus });
        expect(result.failures).toHaveLength(1);
        expect(result.failures[0]).toMatch(message);
    });

    it('stops a version below the current prod, with no rollback way out', () => {
        const target = parse('desktop-studio-prod-v0.1.5');
        const result = checkProd({
            ...passing,
            target,
            rollback: false,
            tagShas: { 'desktop-studio-dev-v0.1.5': sha('c'), 'desktop-studio-prod-v0.1.5': sha('c') },
        });
        expect(result.failures).toEqual(['0.1.5 is lower than the current prod 0.2.0 (desktop-studio-prod-v0.2.0)']);
    });

    it('stops a rerun of the current prod version', () => {
        const target = parse('desktop-studio-prod-v0.2.0');
        const result = checkProd({
            ...passing,
            target,
            tagShas: { 'desktop-studio-dev-v0.2.0': sha('d'), 'desktop-studio-prod-v0.2.0': sha('d') },
        });
        expect(result.failures).toEqual([
            '0.2.0 is already the current prod (desktop-studio-prod-v0.2.0); release a higher version',
        ]);
    });

    it('ignores old dou-studio tags and other products when reading the current prod', () => {
        expect(checkProd(passing).currentProd).toBe('desktop-studio-prod-v0.2.0');
    });
});

describe('product commands', () => {
    const deps = ({ tags, releases }) => ({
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
    const capture = (argv, d) => {
        const out = [];
        const code = main(argv, d, text => out.push(text));
        return { code, out: out.join('\n') };
    };
    const success = '<!-- desktop-studio-release status=success -->\nDoU Studio for the dev stage.';
    const releases = {
        'desktop-studio-dev-v0.2.0': { body: success, isPrerelease: true },
        'desktop-studio-prod-v0.2.0': { body: '<!-- desktop-studio-release status=success -->', isPrerelease: false },
        'desktop-studio-dev-v0.3.0': { body: success, isPrerelease: true },
    };
    const tags = {
        'desktop-studio-dev-v0.3.0': 'e'.repeat(40),
        'desktop-studio-prod-v0.3.0': 'e'.repeat(40),
    };
    const guardArgs = tag => ['product-guard', '--product', PRODUCT, '--marker', MARKER, '--tag', tag];

    it('resolves the env and version of a product tag', () => {
        expect(
            capture(
                ['product-resolve', '--product', PRODUCT, '--tag', 'desktop-studio-prod-v0.3.0'],
                deps({ tags, releases })
            )
        ).toEqual({
            code: 0,
            out: 'env=prod\nversion=0.3.0\ntag=desktop-studio-prod-v0.3.0',
        });
    });

    it('refuses to resolve an old dou-studio tag', () => {
        expect(() =>
            capture(
                ['product-resolve', '--product', PRODUCT, '--tag', 'dou-studio-prod-v0.3.0'],
                deps({ tags, releases })
            )
        ).toThrow(/is not a desktop-studio release tag/);
    });

    it('passes the guard when the dev release carries the success marker', () => {
        const result = capture(guardArgs('desktop-studio-prod-v0.3.0'), deps({ tags, releases }));
        expect(result.code).toBe(0);
        expect(result.out).toMatch(/Guard passed for desktop-studio-prod-v0.3.0/);
    });

    it('stops the guard when the dev release has only a web-release marker', () => {
        const webMarked = {
            ...releases,
            'desktop-studio-dev-v0.3.0': { body: '<!-- web-release status=success -->', isPrerelease: true },
        };
        const result = capture(guardArgs('desktop-studio-prod-v0.3.0'), deps({ tags, releases: webMarked }));
        expect(result.code).toBe(1);
        expect(result.out).toMatch(/has no dev release recording its deploy/);
    });

    it('refuses to guard a dev tag', () => {
        expect(() => capture(guardArgs('desktop-studio-dev-v0.3.0'), deps({ tags, releases }))).toThrow(
            /prod tags only/
        );
    });

    it('ignores a rollback flag', () => {
        const result = capture(
            [...guardArgs('desktop-studio-prod-v0.3.0'), '--rollback', 'true'],
            deps({ tags, releases })
        );
        expect(result.code).toBe(0);
    });
});
