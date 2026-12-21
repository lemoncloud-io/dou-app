import { MINI_APP_ICON_BYTE_LIMIT } from '@chatic/mini-app-host';

import { readMiniAppIcon, readMiniAppMeta, readStoredMiniAppMeta, storeMiniAppMeta } from './miniAppMeta';

const HTML = `<html><head>
    <meta name="application-name" content="DoU Shop">
    <link rel="apple-touch-icon" href="/icon.png">
</head></html>`;

const pngOf = (side: number, pad = 32) =>
    Uint8Array.from([
        0x89,
        0x50,
        0x4e,
        0x47,
        0x0d,
        0x0a,
        0x1a,
        0x0a,
        0,
        0,
        0,
        13,
        0x49,
        0x48,
        0x44,
        0x52,
        0,
        0,
        side >> 8,
        side & 0xff,
        0,
        0,
        side >> 8,
        side & 0xff,
        ...new Array(pad).fill(0),
    ]);

interface Served {
    status?: number;
    type?: string;
    length?: number;
    text?: string;
    data?: Uint8Array;
    chunks?: Uint8Array[];
}

const response = (url: string, served: Served) => {
    const reader = served.chunks
        ? (() => {
              const queue = [...(served.chunks as Uint8Array[])];
              return {
                  read: jest.fn(async () =>
                      queue.length
                          ? { done: false, value: queue.shift() as Uint8Array }
                          : { done: true, value: undefined }
                  ),
                  cancel: jest.fn(async () => undefined),
              };
          })()
        : undefined;
    return {
        ok: (served.status ?? 200) < 400,
        status: served.status ?? 200,
        url,
        headers: {
            get: (name: string) =>
                name === 'content-type'
                    ? (served.type ?? null)
                    : name === 'content-length' && served.length !== undefined
                      ? String(served.length)
                      : null,
        },
        body: reader ? { getReader: () => reader, cancel: jest.fn(async () => undefined) } : null,
        text: async () => served.text ?? '',
        arrayBuffer: jest.fn(async () => (served.data ?? new Uint8Array()).buffer),
        reader,
    };
};

const install = (serve: (url: string) => Served) => {
    const made: ReturnType<typeof response>[] = [];
    const fetch = jest.fn(async (url: string) => {
        const next = response(url, serve(url));
        made.push(next);
        return next;
    });
    globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
    return { fetch, made };
};

beforeEach(() => window.localStorage.clear());

afterEach(() => {
    delete (globalThis as { fetch?: unknown }).fetch;
});

describe('readMiniAppMeta', () => {
    it('asks the origin root without credentials or a referrer, and does not load the icon', async () => {
        const { fetch } = install(() => ({ text: HTML, type: 'text/html' }));

        await expect(readMiniAppMeta('https://shop.example/menu')).resolves.toEqual({
            name: 'DoU Shop',
            icon: 'https://shop.example/icon.png',
            permissions: [],
        });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch).toHaveBeenCalledWith(
            'https://shop.example/index.html',
            expect.objectContaining({ mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' })
        );
    });
});

describe('readMiniAppIcon', () => {
    const ICON = 'https://shop.example/icon.png';

    it('hands back the checked file as a data address', async () => {
        const data = pngOf(192);
        install(() => ({ type: 'image/png', data }));

        const source = await readMiniAppIcon(ICON, 'https://shop.example/');

        expect(source).toBe(`data:image/png;base64,${Buffer.from(data).toString('base64')}`);
    });

    it('does not read the body of a file of the wrong type or declared too heavy', async () => {
        const svg = install(() => ({ type: 'image/svg+xml', data: pngOf(192) }));
        await expect(readMiniAppIcon(ICON, 'https://shop.example/')).resolves.toBeNull();
        expect(svg.made[0].arrayBuffer).not.toHaveBeenCalled();

        const heavy = install(() => ({ type: 'image/png', length: MINI_APP_ICON_BYTE_LIMIT + 1, data: pngOf(192) }));
        await expect(readMiniAppIcon(ICON, 'https://shop.example/')).resolves.toBeNull();
        expect(heavy.made[0].arrayBuffer).not.toHaveBeenCalled();
    });

    it('stops reading as soon as the file passes the byte limit', async () => {
        const chunk = new Uint8Array(100 * 1024);
        chunk.set(pngOf(192).subarray(0, 24));
        const { made } = install(() => ({
            type: 'image/png',
            chunks: [chunk, new Uint8Array(100 * 1024), new Uint8Array(100 * 1024), new Uint8Array(100 * 1024)],
        }));

        await expect(readMiniAppIcon(ICON, 'https://shop.example/')).resolves.toBeNull();
        expect(made[0].reader?.cancel).toHaveBeenCalled();
        expect(made[0].reader?.read).toHaveBeenCalledTimes(3);
    });

    it('reads a streamed file under the limit', async () => {
        const data = pngOf(128);
        install(() => ({ type: 'image/png', chunks: [data.subarray(0, 10), data.subarray(10)] }));

        await expect(readMiniAppIcon(ICON, 'https://shop.example/')).resolves.toMatch(/^data:image\/png;base64,/);
    });

    it('refuses an icon too small, found by its header', async () => {
        install(() => ({ type: 'image/png', data: pngOf(32) }));
        await expect(readMiniAppIcon(ICON, 'https://shop.example/')).resolves.toBeNull();
    });
});

describe('the kept meta', () => {
    it('is kept per cloud and mini app, and read back only for the same address', () => {
        storeMiniAppMeta('c1', 'shop', { url: 'https://shop.example/', meta: { permissions: [] }, readAt: 5 });

        expect(readStoredMiniAppMeta('c1', 'shop', 'https://shop.example/')).toEqual({
            url: 'https://shop.example/',
            meta: { permissions: [] },
            readAt: 5,
        });
        expect(readStoredMiniAppMeta('c1', 'shop', 'https://moved.example/')).toBeNull();
        expect(readStoredMiniAppMeta('c2', 'shop', 'https://shop.example/')).toBeNull();
    });

    it('reads a broken entry as nothing kept', () => {
        window.localStorage.setItem('dou.miniAppMeta.c1/shop', '{not json');
        expect(readStoredMiniAppMeta('c1', 'shop', 'https://shop.example/')).toBeNull();
    });
});
