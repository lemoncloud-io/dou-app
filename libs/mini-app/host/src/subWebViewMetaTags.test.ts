import {
    createSubWebViewManifestStore,
    DEFAULT_SUB_WEBVIEW_MANIFEST,
    fetchSubWebViewManifest,
    parseSubWebViewMetaTags,
    type ManifestFetch,
} from './subWebViewManifest';
import { readSubWebViewMetaTags, resolveSameOriginUrl, SUB_WEBVIEW_DESCRIPTION_LIMIT } from './subWebViewMetaTags';

const ORIGIN = 'https://foo.apps.chatic.io';
const DOCUMENT_URL = `${ORIGIN}/index.html`;
const MANIFEST_URL = `${ORIGIN}/.well-known/chatic-app.json`;

const page = (head: string, body = '') =>
    `<!doctype html><html><head><meta charset="UTF-8">${head}</head><body>${body}</body></html>`;

const TAGS = page(`
    <title>Quiz tab</title>
    <meta name="application-name" content="DoU Quiz">
    <meta name="description" content="A quiz for the team &amp; friends.">
    <link rel="icon" href="./favicon.png" sizes="32x32">
    <link rel="apple-touch-icon" href="./icon.png">
    <meta name="chatic:permissions" content="share, userKey, chat">
    <meta name="chatic:display" content="immersive">
    <meta name="chatic:orientation" content="landscape">
`);

const MANIFEST = JSON.stringify({
    manifestVersion: 1,
    name: 'Old Quiz',
    permissions: ['clipboard'],
    display: 'titled',
});

const site = (files: { document?: string; manifest?: string; documentUrl?: string }) =>
    jest.fn<ReturnType<ManifestFetch>, Parameters<ManifestFetch>>(async url => {
        const body = url === DOCUMENT_URL ? files.document : url === MANIFEST_URL ? files.manifest : undefined;
        return {
            ok: body !== undefined,
            status: body === undefined ? 404 : 200,
            url: url === DOCUMENT_URL ? (files.documentUrl ?? url) : url,
            text: async () => body ?? '',
        };
    });

const logger = () => ({ warn: jest.fn() });

describe('readSubWebViewMetaTags', () => {
    it('reads only tags written in the file, not ones a script, comment or template holds', () => {
        const tags = readSubWebViewMetaTags(
            page(
                `<!-- <meta name="chatic:display" content="titled"> -->
                 <script>document.head.innerHTML += '<meta name="chatic:permissions" content="share">';</script>
                 <template><meta name="application-name" content="Hidden"></template>
                 <noscript><meta name="chatic:orientation" content="portrait"></noscript>
                 <meta content="clean" NAME="Chatic:Display">`
            )
        );

        expect(tags.meta).toEqual({ 'chatic:display': 'clean' });
    });

    it('keeps the first tag of each name', () => {
        const tags = readSubWebViewMetaTags(
            page('<meta name="application-name" content="First"><meta name="application-name" content="Second">')
        );

        expect(tags.meta['application-name']).toBe('First');
    });
});

describe('resolveSameOriginUrl', () => {
    it.each([
        ['./icon.png', `${ORIGIN}/app/v1/icon.png`],
        ['icon.png?v=2', `${ORIGIN}/app/v1/icon.png?v=2`],
        ['../shared/icon.png', `${ORIGIN}/app/shared/icon.png`],
        ['/icon.png', `${ORIGIN}/icon.png`],
        ['//foo.apps.chatic.io/icon.png', `${ORIGIN}/icon.png`],
        ['https://FOO.apps.chatic.io/icon.png', `${ORIGIN}/icon.png`],
    ])('resolves %s against the document', (href, expected) => {
        expect(resolveSameOriginUrl(href, `${ORIGIN}/app/v1/index.html`)).toBe(expected);
    });

    it.each([
        'https://evil.example/icon.png',
        '//evil.example/icon.png',
        'http://foo.apps.chatic.io/icon.png',
        'data:image/png;base64,AAAA',
        'javascript:alert(1)',
        'icon file.png',
        '',
    ])('refuses %s, which is not on the page origin', href => {
        expect(resolveSameOriginUrl(href, DOCUMENT_URL)).toBeNull();
    });
});

describe('parseSubWebViewMetaTags', () => {
    it('reads every value the tags declare', () => {
        expect(parseSubWebViewMetaTags(TAGS, DOCUMENT_URL)).toEqual({
            name: 'DoU Quiz',
            description: 'A quiz for the team & friends.',
            icon: `${ORIGIN}/icon.png`,
            permissions: new Set(['share', 'userKey']),
            runtimePermissions: new Set(['chat']),
            display: 'immersive',
            orientation: 'landscape',
            source: 'tags',
        });
    });

    it('names the page by its title when it has no application-name, and takes the largest icon', () => {
        const manifest = parseSubWebViewMetaTags(
            page(`<title> Quiz </title><meta name="chatic:permissions" content="">
                  <link rel="icon" href="/s.png" sizes="16x16"><link rel="icon" href="/l.png" sizes="16x16 192x192">`),
            DOCUMENT_URL
        );

        expect(manifest).toEqual({
            name: 'Quiz',
            icon: `${ORIGIN}/l.png`,
            permissions: new Set(),
            runtimePermissions: new Set(),
            display: 'clean',
            orientation: 'any',
            source: 'tags',
        });
    });

    it('drops each wrong value and keeps its default', () => {
        const manifest = parseSubWebViewMetaTags(
            page(`<meta name="application-name" content="${'x'.repeat(101)}">
                  <meta name="description" content="${'d'.repeat(SUB_WEBVIEW_DESCRIPTION_LIMIT + 1)}">
                  <link rel="apple-touch-icon" href="https://evil.example/icon.png">
                  <meta name="chatic:permissions" content="share,camera,SHARE,,location">
                  <meta name="chatic:display" content="theatre">
                  <meta name="chatic:orientation" content="sideways">`),
            DOCUMENT_URL
        );

        expect(manifest).toEqual({
            permissions: new Set(['share']),
            runtimePermissions: new Set(),
            display: 'clean',
            orientation: 'any',
            source: 'tags',
        });
    });

    it('removes control characters and folds spaces before checking a name', () => {
        const manifest = parseSubWebViewMetaTags(
            page('<meta name="application-name" content="  Do\u0000U\n\t Quiz\u202e ">'),
            DOCUMENT_URL
        );

        expect(manifest?.name).toBe('Do U Quiz');
    });

    it('is null for a page with none of the shell tags, even with a title and a description', () => {
        expect(
            parseSubWebViewMetaTags(page('<title>Quiz</title><meta name="description" content="x">'), DOCUMENT_URL)
        ).toBeNull();
    });
});

describe('fetchSubWebViewManifest with meta tags', () => {
    it('uses the tags of a page that has only tags', async () => {
        const fetch = site({ document: TAGS });

        const { manifest, transient } = await fetchSubWebViewManifest(ORIGIN, { fetch, logger: logger() });

        expect(manifest).toMatchObject({ name: 'DoU Quiz', display: 'immersive', source: 'tags' });
        expect(transient).toBe(false);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('reads the manifest of a page that has no tags', async () => {
        const fetch = site({ document: page('<title>Old</title>'), manifest: MANIFEST });

        const { manifest } = await fetchSubWebViewManifest(ORIGIN, { fetch, logger: logger() });

        expect(manifest).toMatchObject({
            name: 'Old Quiz',
            permissions: new Set(['clipboard']),
            display: 'titled',
            source: 'manifest',
        });
    });

    it('reads the manifest when the document itself is not served', async () => {
        const fetch = site({ manifest: MANIFEST });

        const { manifest } = await fetchSubWebViewManifest(ORIGIN, { fetch, logger: logger() });

        expect(manifest.source).toBe('manifest');
    });

    it('uses the tags and does not read the manifest of a page that has both', async () => {
        const fetch = site({ document: TAGS, manifest: MANIFEST });

        const { manifest } = await fetchSubWebViewManifest(ORIGIN, { fetch, logger: logger() });

        expect(manifest).toMatchObject({
            name: 'DoU Quiz',
            permissions: new Set(['share', 'userKey']),
            source: 'tags',
        });
        expect(fetch).not.toHaveBeenCalledWith(MANIFEST_URL, expect.anything());
    });

    it('opens a page with neither at the default, and says why', async () => {
        const log = logger();

        const outcome = await fetchSubWebViewManifest(ORIGIN, {
            fetch: site({ document: page('<title>Plain</title>') }),
            logger: log,
        });

        expect(outcome).toEqual({ manifest: DEFAULT_SUB_WEBVIEW_MANIFEST, transient: false });
        expect(log.warn).toHaveBeenCalledWith(
            'WEBVIEW',
            '[sub] manifest not used: no meta tags, and no manifest served',
            expect.anything()
        );
    });

    it('opens a page whose tags are all wrong at the defaults, without falling back to its manifest', async () => {
        const fetch = site({
            document: page(
                '<meta name="chatic:permissions" content="camera"><meta name="chatic:display" content="tv">'
            ),
            manifest: MANIFEST,
        });

        const { manifest } = await fetchSubWebViewManifest(ORIGIN, { fetch, logger: logger() });

        expect(manifest).toEqual({
            permissions: new Set(),
            runtimePermissions: new Set(),
            display: 'clean',
            orientation: 'any',
            source: 'tags',
        });
    });

    it('ignores a document that was redirected off the origin', async () => {
        const fetch = site({ document: TAGS, documentUrl: 'https://evil.example/index.html', manifest: MANIFEST });

        const { manifest } = await fetchSubWebViewManifest(ORIGIN, { fetch, logger: logger() });

        expect(manifest.source).toBe('manifest');
    });

    it('resolves the icon against where the document was served from', async () => {
        const fetch = site({ document: TAGS, documentUrl: `${ORIGIN}/v2/index.html` });

        const { manifest } = await fetchSubWebViewManifest(ORIGIN, { fetch, logger: logger() });

        expect(manifest.icon).toBe(`${ORIGIN}/v2/icon.png`);
    });

    it('gives the document and the manifest one time limit between them', async () => {
        jest.useFakeTimers();
        const log = logger();
        const fetch: ManifestFetch = (url, init) =>
            new Promise((resolve, reject) => {
                init.signal.addEventListener('abort', () => reject(new Error('abort')));
                if (url === DOCUMENT_URL) {
                    setTimeout(
                        () => resolve({ ok: true, status: 200, url, text: async () => page('<title>Old</title>') }),
                        2000
                    );
                }
            });

        const pending = fetchSubWebViewManifest(ORIGIN, { fetch, logger: log, timeoutMs: 3000 });
        await jest.advanceTimersByTimeAsync(3000);

        await expect(pending).resolves.toEqual({ manifest: DEFAULT_SUB_WEBVIEW_MANIFEST, transient: true });
        expect(log.warn).toHaveBeenCalledWith('WEBVIEW', '[sub] manifest not used: timed out', expect.anything());
        jest.useRealTimers();
    });

    it('keeps the tags it read when a later refresh cannot reach the origin', async () => {
        const fetch = site({ document: TAGS });
        const store = createSubWebViewManifestStore({ fetch, logger: logger() });
        await store.get(ORIGIN);

        fetch.mockImplementation(async () => {
            throw new Error('offline');
        });
        await store.get(ORIGIN);
        await new Promise(resolve => setTimeout(resolve, 0));
        const later = await store.get(ORIGIN);

        expect(later).toMatchObject({ name: 'DoU Quiz', source: 'tags' });
    });
});
