import { config } from '@chatic/config';

import {
    POLICY_MAX_CHARACTERS,
    PolicyReadError,
    type PolicyFetch,
    localDateOf,
    parsePolicyEdition,
    parsePolicyIndex,
    pickPolicyEdition,
    policyDataBaseUrl,
    policyEditionQuery,
    readPolicyEdition,
} from './policyEditions';

const INDEX = [
    { doc: 'terms', effective: '2026-04-02', langs: ['ko', 'en'], sha256: 'a' },
    { doc: 'terms', effective: '2025-03-05', langs: ['ko', 'en'], sha256: 'b' },
    { doc: 'privacy', effective: '2025-03-05', langs: ['ko'], sha256: 'c' },
    { doc: 'terms', effective: '2027-01-01', langs: ['ko', 'en'], sha256: 'd' },
];

const edition = (effectiveDate: string) => ({
    title: 'Terms of Service',
    subtitle: 'DoU Terms of Service',
    currentVersion: 'v1.1',
    versions: [
        {
            version: 'v1.1',
            effectiveDate,
            sections: [{ title: 'Article 1', content: 'one\ntwo', subsections: [{ title: 'a', content: 'b' }] }],
        },
    ],
});

const respond = (body: unknown, init: { status?: number; headers?: Record<string, string> } = {}) =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status: init.status ?? 200,
        headers: init.headers,
    });

const fetchFrom = (files: Record<string, () => Response>) =>
    jest.fn(async (url: string) => {
        const file = files[url];
        if (!file) {
            return respond('<!doctype html>', { status: 404 });
        }
        return file();
    });

const BASE = 'https://app-dev.chatic.io/policy-data/v1';
const now = () => new Date(2026, 11, 21, 9);

describe('policyEditions', () => {
    beforeEach(() => {
        jest.spyOn(config, 'get').mockReturnValue('https://app-dev.chatic.io');
    });
    afterEach(() => jest.restoreAllMocks());

    it('builds the data address from the configured https origin', () => {
        expect(policyDataBaseUrl()).toBe(BASE);
    });

    it('drops any path the configured address carries', () => {
        jest.spyOn(config, 'get').mockReturnValue('https://app.chatic.io/somewhere?x=1');
        expect(policyDataBaseUrl()).toBe('https://app.chatic.io/policy-data/v1');
    });

    it.each([
        ['http://app.chatic.io'],
        ['not a url'],
        [undefined],
        ['javascript:alert(1)'],
        ['https://user@evil.example'],
        ['https://app.chatic.io.evil.example\\@x'],
    ])('refuses a base address that is not https: %s', value => {
        jest.spyOn(config, 'get').mockReturnValue(value);
        expect(() => policyDataBaseUrl()).toThrow(PolicyReadError);
    });

    it('picks the latest edition in effective today, not a future one', () => {
        expect(pickPolicyEdition(parsePolicyIndex(INDEX), 'terms', 'en', '2026-12-21')).toEqual({
            effective: '2026-04-02',
            language: 'en',
        });
        expect(pickPolicyEdition(parsePolicyIndex(INDEX), 'terms', 'en', '2026-04-01')).toEqual({
            effective: '2025-03-05',
            language: 'en',
        });
    });

    it('falls back to the Korean original when the language is not published', () => {
        expect(pickPolicyEdition(parsePolicyIndex(INDEX), 'privacy', 'en', '2026-12-21')).toEqual({
            effective: '2025-03-05',
            language: 'ko',
        });
    });

    it('ignores index entries whose date or language could leave the data folder', () => {
        const hostile = parsePolicyIndex([
            { doc: 'terms', effective: '../../evil', langs: ['ko'] },
            { doc: 'terms', effective: '2026-01-01', langs: ['ko/../../x', 'en?'] },
            'junk',
            null,
        ]);
        expect(() => pickPolicyEdition(hostile, 'terms', 'ko', '2026-12-21')).toThrow(
            expect.objectContaining({ failure: 'missing' })
        );
    });

    it('refuses the newest edition when it has neither the language nor Korean, rather than an older one', () => {
        const index = parsePolicyIndex([
            { doc: 'terms', effective: '2026-04-02', langs: ['en'] },
            { doc: 'terms', effective: '2025-03-05', langs: ['ko', 'en'] },
        ]);
        expect(() => pickPolicyEdition(index, 'terms', 'ko', '2026-12-21')).toThrow(
            expect.objectContaining({ failure: 'missing' })
        );
    });

    it('refuses sections nested deeper than four levels', () => {
        const deep = (n: number): object => ({
            title: 't',
            content: 'c',
            ...(n > 0 ? { subsections: [deep(n - 1)] } : {}),
        });
        const raw = { ...edition('x'), versions: [{ effectiveDate: 'x', sections: [deep(4)] }] };
        expect(() => parsePolicyEdition(raw, 'terms', 'ko', '2026-04-02')).toThrow(/nested too deep/);
    });

    it('refuses an index that is not a list', () => {
        expect(() => parsePolicyIndex({ terms: [] })).toThrow(expect.objectContaining({ failure: 'shape' }));
    });

    it('reads the current version with its sections and subsections', () => {
        expect(parsePolicyEdition(edition('April 2, 2026'), 'terms', 'en', '2026-04-02')).toEqual({
            document: 'terms',
            language: 'en',
            effective: '2026-04-02',
            title: 'Terms of Service',
            effectiveDate: 'April 2, 2026',
            sections: [{ title: 'Article 1', content: 'one\ntwo', subsections: [{ title: 'a', content: 'b' }] }],
        });
    });

    it.each([
        [
            'a section with markup in an object',
            {
                ...edition('x'),
                versions: [{ effectiveDate: 'x', sections: [{ title: 'a', content: { html: '<b>' } }] }],
            },
        ],
        ['no versions', { title: 't' }],
        ['a non-string date', { ...edition('x'), versions: [{ effectiveDate: 1, sections: [] }] }],
        ['sections that are not a list', { ...edition('x'), versions: [{ effectiveDate: 'x', sections: 'text' }] }],
    ])('refuses an edition with %s', (_label, raw) => {
        expect(() => parsePolicyEdition(raw, 'terms', 'ko', '2026-04-02')).toThrow(
            expect.objectContaining({ failure: 'shape' })
        );
    });

    it('reads the index and then the picked edition, sending no credentials', async () => {
        const fetchImpl = fetchFrom({
            [`${BASE}/index.json`]: () => respond(INDEX),
            [`${BASE}/terms/2026-04-02.en.json`]: () => respond(edition('April 2, 2026')),
        });

        const result = await readPolicyEdition('terms', 'en', { fetch: fetchImpl as unknown as PolicyFetch, now });

        expect(result.effectiveDate).toBe('April 2, 2026');
        expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([
            `${BASE}/index.json`,
            `${BASE}/terms/2026-04-02.en.json`,
        ]);
        for (const call of fetchImpl.mock.calls as unknown as [string, RequestInit][]) {
            expect(call[1]).toEqual(expect.objectContaining({ credentials: 'omit' }));
        }
    });

    it('reports a missing edition file as a status failure', async () => {
        const fetchImpl = fetchFrom({ [`${BASE}/index.json`]: () => respond(INDEX) });

        await expect(
            readPolicyEdition('terms', 'ko', { fetch: fetchImpl as unknown as PolicyFetch, now })
        ).rejects.toMatchObject({ failure: 'status' });
    });

    it('reports a network error', async () => {
        const fetchImpl = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));

        await expect(
            readPolicyEdition('terms', 'ko', { fetch: fetchImpl as unknown as PolicyFetch, now })
        ).rejects.toMatchObject({
            failure: 'network',
        });
    });

    it('gives up on a read that never answers', async () => {
        const fetchImpl = jest.fn(
            (_url: string, init?: RequestInit) =>
                new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
                })
        );

        await expect(
            readPolicyEdition('terms', 'ko', { fetch: fetchImpl as unknown as PolicyFetch, now, timeoutMs: 20 })
        ).rejects.toMatchObject({ failure: 'timeout' });
    });

    it('refuses a file larger than the cap', async () => {
        const fetchImpl = fetchFrom({
            [`${BASE}/index.json`]: () =>
                respond(INDEX, { headers: { 'content-length': String(POLICY_MAX_CHARACTERS + 1) } }),
        });

        await expect(
            readPolicyEdition('terms', 'ko', { fetch: fetchImpl as unknown as PolicyFetch, now })
        ).rejects.toMatchObject({ failure: 'too-large' });
    });

    it('refuses a body longer than the cap when no length is declared', async () => {
        const fetchImpl = fetchFrom({ [`${BASE}/index.json`]: () => respond('x'.repeat(POLICY_MAX_CHARACTERS + 1)) });

        await expect(
            readPolicyEdition('terms', 'ko', { fetch: fetchImpl as unknown as PolicyFetch, now })
        ).rejects.toMatchObject({ failure: 'too-large' });
    });

    it('reports a base address it cannot use as a config failure', async () => {
        jest.spyOn(config, 'get').mockReturnValue('http://app.chatic.io');

        await expect(readPolicyEdition('terms', 'ko', { fetch: jest.fn(), now })).rejects.toMatchObject({
            failure: 'config',
        });
    });

    it('retries a failed read once, but not one that timed out', () => {
        const { retry } = policyEditionQuery('terms', 'ko');
        expect(retry(0, new PolicyReadError('status', 'x'))).toBe(true);
        expect(retry(1, new PolicyReadError('status', 'x'))).toBe(false);
        expect(retry(0, new PolicyReadError('timeout', 'x'))).toBe(false);
    });

    it('refuses a body that is not JSON', async () => {
        const fetchImpl = fetchFrom({ [`${BASE}/index.json`]: () => respond('<!doctype html>') });

        await expect(
            readPolicyEdition('terms', 'ko', { fetch: fetchImpl as unknown as PolicyFetch, now })
        ).rejects.toMatchObject({ failure: 'shape' });
    });

    it('refuses a document it does not know', async () => {
        await expect(readPolicyEdition('child' as 'terms', 'ko', { now })).rejects.toMatchObject({
            failure: 'missing',
        });
    });

    it('writes the local calendar date', () => {
        expect(localDateOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    });

    it('keys the query by document and language', () => {
        expect(policyEditionQuery('privacy', 'en').queryKey).toEqual(['policyEdition', 'privacy', 'en']);
    });
});
