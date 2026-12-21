import {
    checkMiniAppIcon,
    fetchMiniAppIcon,
    fetchMiniAppMeta,
    MINI_APP_ICON_BYTE_LIMIT,
    miniAppCardOf,
    miniAppDocumentUrl,
    MiniAppMetaUnreachable,
    readMiniAppIconHeader,
    type MiniAppIconFetch,
} from './miniAppCard';
import type { ManifestFetch } from './subWebViewManifest';

const APP = { name: 'Quiz (registered)', url: 'https://quiz.example.com/play?x=1' };
const DOCUMENT_URL = 'https://quiz.example.com/index.html';
const ICON = 'https://quiz.example.com/icons/app.png';

const GOOD_ICON = { type: 'image/png', bytes: 20_000, width: 192, height: 192 };

const bytes = (...parts: (number[] | string)[]): Uint8Array =>
    Uint8Array.from(parts.flatMap(part => (typeof part === 'string' ? Array.from(part, c => c.charCodeAt(0)) : part)));
const u32be = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
const u16be = (n: number) => [(n >>> 8) & 0xff, n & 0xff];
const u16le = (n: number) => [n & 0xff, (n >>> 8) & 0xff];
const u24le = (n: number) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff];

const png = (width: number, height: number, pad = 64) =>
    bytes(
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        u32be(13),
        'IHDR',
        u32be(width),
        u32be(height),
        new Array(pad).fill(0)
    );
const jpeg = (width: number, height: number) =>
    bytes(
        [0xff, 0xd8],
        [0xff, 0xe0],
        u16be(16),
        new Array(14).fill(0),
        [0xff, 0xc0],
        u16be(17),
        [8],
        u16be(height),
        u16be(width),
        new Array(12).fill(0)
    );
const webpX = (width: number, height: number) =>
    bytes('RIFF', u32be(0), 'WEBP', 'VP8X', u32be(10), [0, 0, 0, 0], u24le(width - 1), u24le(height - 1), [0, 0]);
const webpLossy = (width: number, height: number) =>
    bytes(
        'RIFF',
        u32be(0),
        'WEBP',
        'VP8 ',
        u32be(0),
        [0, 0, 0],
        [0x9d, 0x01, 0x2a],
        u16le(width),
        u16le(height),
        [0, 0]
    );
const webpLossless = (width: number, height: number) => {
    const w = width - 1;
    const h = height - 1;
    return bytes(
        'RIFF',
        u32be(0),
        'WEBP',
        'VP8L',
        u32be(0),
        [0x2f],
        [w & 0xff, ((w >> 8) & 0x3f) | ((h & 0x3) << 6), (h >> 2) & 0xff, (h >> 10) & 0x0f],
        [0, 0]
    );
};

const page = (head: string) => `<!doctype html><html><head>${head}</head><body></body></html>`;

const TAGS = page(`
    <title>Quiz tab</title>
    <meta name="application-name" content="DoU Quiz">
    <meta name="description" content="A quiz for the team.">
    <link rel="apple-touch-icon" href="./icons/app.png">
    <meta name="chatic:permissions" content="share, user, nonsense">
`);

const site = (
    document: string | undefined,
    { status, url }: { status?: number; url?: string } = {}
): jest.Mock<ReturnType<ManifestFetch>, Parameters<ManifestFetch>> =>
    jest.fn<ReturnType<ManifestFetch>, Parameters<ManifestFetch>>(async requested => ({
        ok: document !== undefined && (status ?? 200) < 400,
        status: status ?? (document === undefined ? 404 : 200),
        url: url ?? requested,
        text: async () => document ?? '',
    }));

const iconServer = (
    file: { data?: Uint8Array | null; type?: string; status?: number; url?: string } = {}
): jest.Mock<ReturnType<MiniAppIconFetch>, Parameters<MiniAppIconFetch>> =>
    jest.fn<ReturnType<MiniAppIconFetch>, Parameters<MiniAppIconFetch>>(async requested => ({
        ok: (file.status ?? 200) < 400,
        status: file.status ?? 200,
        url: file.url ?? requested,
        type: file.type ?? 'image/png',
        data: file.data === undefined ? png(192, 192) : file.data,
    }));

describe('checkMiniAppIcon', () => {
    it.each(['image/png', 'image/webp', 'image/jpeg', 'image/PNG; charset=binary'])('accepts %s', type => {
        expect(checkMiniAppIcon({ ...GOOD_ICON, type })).toBeNull();
    });

    it.each(['image/svg+xml', 'image/gif', 'text/html', ''])('refuses the format %p', type => {
        expect(checkMiniAppIcon({ ...GOOD_ICON, type })).toBe('format');
    });

    it('refuses a file over the byte limit, and an empty one', () => {
        expect(checkMiniAppIcon({ ...GOOD_ICON, bytes: MINI_APP_ICON_BYTE_LIMIT })).toBeNull();
        expect(checkMiniAppIcon({ ...GOOD_ICON, bytes: MINI_APP_ICON_BYTE_LIMIT + 1 })).toBe('tooHeavy');
        expect(checkMiniAppIcon({ ...GOOD_ICON, bytes: 0 })).toBe('tooHeavy');
    });

    it('refuses an icon that is not square', () => {
        expect(checkMiniAppIcon({ ...GOOD_ICON, width: 192, height: 180 })).toBe('notSquare');
    });

    it('takes sides from 64 to 1024 only', () => {
        expect(checkMiniAppIcon({ ...GOOD_ICON, width: 64, height: 64 })).toBeNull();
        expect(checkMiniAppIcon({ ...GOOD_ICON, width: 1024, height: 1024 })).toBeNull();
        expect(checkMiniAppIcon({ ...GOOD_ICON, width: 63, height: 63 })).toBe('tooSmall');
        expect(checkMiniAppIcon({ ...GOOD_ICON, width: 1025, height: 1025 })).toBe('tooLarge');
    });
});

describe('readMiniAppIconHeader', () => {
    it('reads the size of a PNG, a JPEG and the three WebP kinds without decoding them', () => {
        expect(readMiniAppIconHeader(png(180, 120))).toEqual({ type: 'image/png', width: 180, height: 120 });
        expect(readMiniAppIconHeader(jpeg(256, 200))).toEqual({ type: 'image/jpeg', width: 256, height: 200 });
        expect(readMiniAppIconHeader(webpX(512, 300))).toEqual({ type: 'image/webp', width: 512, height: 300 });
        expect(readMiniAppIconHeader(webpLossy(128, 96))).toEqual({ type: 'image/webp', width: 128, height: 96 });
        expect(readMiniAppIconHeader(webpLossless(700, 1000))).toEqual({
            type: 'image/webp',
            width: 700,
            height: 1000,
        });
    });

    it('reads nothing from an SVG, a GIF or a cut-off file', () => {
        expect(readMiniAppIconHeader(bytes('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
        expect(readMiniAppIconHeader(bytes('GIF89a', new Array(20).fill(0)))).toBeNull();
        expect(readMiniAppIconHeader(png(64, 64).slice(0, 20))).toBeNull();
        expect(readMiniAppIconHeader(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
    });
});

describe('miniAppCardOf', () => {
    it('uses the registered name and nothing else when there is no meta', () => {
        expect(miniAppCardOf(APP, null)).toEqual({ name: APP.name, permissions: [] });
        expect(miniAppCardOf(APP, 'junk')).toEqual({ name: APP.name, permissions: [] });
        expect(miniAppCardOf(APP, { permissions: [] })).toEqual({ name: APP.name, permissions: [] });
    });

    it('shows the values the page declared', () => {
        expect(
            miniAppCardOf(APP, {
                name: 'DoU Quiz',
                description: 'A quiz for the team.',
                icon: ICON,
                permissions: ['user', 'share'],
            })
        ).toEqual({
            name: 'DoU Quiz',
            description: 'A quiz for the team.',
            icon: ICON,
            permissions: ['share', 'user'],
        });
    });

    it('falls back to the registered name for a name too long, empty or only control characters', () => {
        expect(miniAppCardOf(APP, { name: 'x'.repeat(100) }).name).toBe('x'.repeat(100));
        expect(miniAppCardOf(APP, { name: 'x'.repeat(101) }).name).toBe(APP.name);
        expect(miniAppCardOf(APP, { name: '\u0000\u200b ' }).name).toBe(APP.name);
        expect(miniAppCardOf(APP, { name: 42 }).name).toBe(APP.name);
    });

    it('drops a description over 500 characters rather than cutting it', () => {
        expect(miniAppCardOf(APP, { description: 'd'.repeat(500) }).description).toBe('d'.repeat(500));
        expect(miniAppCardOf(APP, { description: 'd'.repeat(501) })).not.toHaveProperty('description');
    });

    it('cleans control characters out of the text it shows', () => {
        expect(miniAppCardOf(APP, { name: 'Do\u202eU\n  Quiz', description: 'a\tb' })).toMatchObject({
            name: 'Do U Quiz',
            description: 'a b',
        });
    });

    it('drops an icon on another origin than the mini app', () => {
        for (const other of [
            'https://cdn.example.com/app.png',
            'https://quiz.example.com.evil.test/app.png',
            'http://quiz.example.com/app.png',
            '//cdn.example.com/app.png',
            'javascript:alert(1)',
            'data:image/png;base64,AAAA',
            './icons/app.png',
        ]) {
            expect(miniAppCardOf(APP, { icon: other })).not.toHaveProperty('icon');
        }
    });

    it('keeps only the permissions a shell knows, in its order, once each', () => {
        expect(miniAppCardOf(APP, { permissions: ['chatSend', 'camera', 'share', 'share'] }).permissions).toEqual([
            'share',
            'chatSend',
        ]);
    });
});

describe('miniAppDocumentUrl', () => {
    it('reads the origin root, whatever path the mini app was registered with', () => {
        expect(miniAppDocumentUrl(APP.url)).toBe(DOCUMENT_URL);
        expect(miniAppDocumentUrl('not a url')).toBeNull();
    });
});

describe('fetchMiniAppMeta', () => {
    it('reads the tags at the origin root and resolves a relative icon against it, without loading the icon', async () => {
        const fetch = site(TAGS);
        await expect(fetchMiniAppMeta(APP.url, { fetch })).resolves.toEqual({
            name: 'DoU Quiz',
            description: 'A quiz for the team.',
            icon: ICON,
            permissions: ['share', 'user'],
        });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith(DOCUMENT_URL, expect.anything());
    });

    it('returns no meta for a page with none of the shell tags', async () => {
        const fetch = site(page('<title>Only a title</title><meta name="description" content="x">'));
        await expect(fetchMiniAppMeta(APP.url, { fetch })).resolves.toBeNull();
    });

    it('returns no meta when the page is missing or redirected off its origin', async () => {
        await expect(fetchMiniAppMeta(APP.url, { fetch: site(undefined) })).resolves.toBeNull();
        await expect(
            fetchMiniAppMeta(APP.url, { fetch: site(TAGS, { url: 'https://elsewhere.example/index.html' }) })
        ).resolves.toBeNull();
    });

    it('says the page could not be reached when the fetch fails, the server errs or asks to wait', async () => {
        const failing = jest.fn(async () => {
            throw new TypeError('Failed to fetch');
        });
        await expect(fetchMiniAppMeta(APP.url, { fetch: failing })).rejects.toBeInstanceOf(MiniAppMetaUnreachable);
        for (const status of [503, 408, 429]) {
            await expect(fetchMiniAppMeta(APP.url, { fetch: site('', { status }) })).rejects.toBeInstanceOf(
                MiniAppMetaUnreachable
            );
        }
    });

    it('gives up after the time limit', async () => {
        const hanging: ManifestFetch = (_url, { signal }) =>
            new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
        await expect(fetchMiniAppMeta(APP.url, { fetch: hanging, timeoutMs: 5 })).rejects.toBeInstanceOf(
            MiniAppMetaUnreachable
        );
    });

    it('leaves out an icon on another origin, and a name or description the shell rules drop', async () => {
        const meta = await fetchMiniAppMeta(APP.url, {
            fetch: site(
                page(
                    `<meta name="application-name" content="${'n'.repeat(101)}"><meta name="description" content="${'d'.repeat(501)}"><link rel="icon" href="https://cdn.example.com/i.png">`
                )
            ),
        });
        expect(meta).toEqual({ permissions: [] });
        expect(miniAppCardOf(APP, meta).name).toBe(APP.name);
    });
});

describe('fetchMiniAppIcon', () => {
    it('hands back the checked bytes of a good icon, asking for the allowed types and the byte limit', async () => {
        const fetchIcon = iconServer();
        const icon = await fetchMiniAppIcon(ICON, APP.url, { fetchIcon });
        expect(icon?.type).toBe('image/png');
        expect(icon?.data).toEqual(png(192, 192));
        expect(fetchIcon).toHaveBeenCalledWith(
            ICON,
            expect.objectContaining({
                limit: MINI_APP_ICON_BYTE_LIMIT,
                types: ['image/png', 'image/webp', 'image/jpeg'],
            })
        );
    });

    it.each([
        ['a JPEG', jpeg(128, 128), 'image/jpeg'],
        ['a WebP', webpX(512, 512), 'image/webp'],
    ])('accepts %s', async (_case, data, type) => {
        await expect(fetchMiniAppIcon(ICON, APP.url, { fetchIcon: iconServer({ data, type }) })).resolves.toMatchObject(
            { type }
        );
    });

    it.each([
        ['an SVG', { type: 'image/svg+xml', data: bytes('<svg/>') }],
        ['a GIF', { type: 'image/gif', data: bytes('GIF89a', new Array(20).fill(0)) }],
        ['a file the fetch stopped reading (too heavy or the wrong type)', { data: null }],
        ['a PNG served as JPEG', { type: 'image/jpeg', data: png(192, 192) }],
        ['a wide image', { data: png(300, 200) }],
        ['a tiny image', { data: png(16, 16) }],
        ['a huge image', { data: png(2048, 2048) }],
        ['a file over the limit', { data: png(192, 192, MINI_APP_ICON_BYTE_LIMIT) }],
        ['a redirect off the origin', { url: 'https://cdn.example.com/app.png' }],
        ['a missing file', { status: 404 }],
    ])('refuses %s', async (_case, file) => {
        await expect(fetchMiniAppIcon(ICON, APP.url, { fetchIcon: iconServer(file) })).resolves.toBeNull();
    });

    it('never asks for an icon on another origin', async () => {
        const fetchIcon = iconServer();
        await expect(fetchMiniAppIcon('https://cdn.example.com/i.png', APP.url, { fetchIcon })).resolves.toBeNull();
        expect(fetchIcon).not.toHaveBeenCalled();
    });

    it('says the icon could not be reached on a network failure or a passing server error', async () => {
        const failing = jest.fn(async () => {
            throw new TypeError('Failed to fetch');
        });
        await expect(fetchMiniAppIcon(ICON, APP.url, { fetchIcon: failing })).rejects.toBeInstanceOf(
            MiniAppMetaUnreachable
        );
        await expect(
            fetchMiniAppIcon(ICON, APP.url, { fetchIcon: iconServer({ status: 503 }) })
        ).rejects.toBeInstanceOf(MiniAppMetaUnreachable);
    });
});
