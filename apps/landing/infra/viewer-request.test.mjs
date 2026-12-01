import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));

const load = file => {
    const context = {};
    vm.createContext(context);
    vm.runInContext(readFileSync(file, 'utf8'), context);
    return uri => context.handler({ request: { uri, querystring: {}, headers: {} } }).uri;
};

describe('app.chatic.io viewer request', () => {
    const route = load(join(here, 'viewer-request.js'));

    it.each([
        ['/', '/'],
        ['/ko', '/ko'],
        ['/ko/', '/ko'],
        ['/policy/terms', '/policy/terms'],
        ['/subscription/plans', '/subscription/plans'],
    ])('serves the prerendered page %s as %s', (uri, key) => {
        expect(route(uri)).toBe(key);
    });

    it.each(['/s/abc', '/i', '/i/xyz', '/apps/x', '/policy/refund', '/subscription/login/callback'])(
        'serves the app route %s from the shell',
        uri => {
            expect(route(uri)).toBe('/shell.html');
        }
    );

    it.each(['/assets/index-abc.js', '/.well-known/apple-app-site-association', '/robots.txt', '/favicon.ico'])(
        'passes the file %s through',
        uri => {
            expect(route(uri)).toBe(uri);
        }
    );

    it.each(['/zz-no-such', '/README.md', '/.DS_Store', '/sss'])('sends the unknown path %s to a missing key', uri => {
        expect(route(uri)).toBe('/__not-found__');
    });
});

describe('block-kit.chatic.io viewer request', () => {
    const route = load(join(here, '../../block-kit-builder/infra/viewer-request.js'));

    it('keeps the one page and its files, and misses everything else', () => {
        expect(route('/')).toBe('/');
        expect(route('/locales/en/common.json')).toBe('/locales/en/common.json');
        expect(route('/favicon.svg')).toBe('/favicon.svg');
        expect(route('/anything')).toBe('/__not-found__');
    });
});
