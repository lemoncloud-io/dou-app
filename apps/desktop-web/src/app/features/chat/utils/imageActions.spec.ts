import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const clipboard = vi.hoisted(() => ({ current: null as { write: (png: Blob) => Promise<void> } | null }));
vi.mock('@chatic/runtime-react', async () => {
    const testing = await import('@chatic/runtime-react/testing');
    return testing.fakeRuntimeModule({
        get links() {
            return { ...testing.browserLinks(), imageClipboard: clipboard.current };
        },
    });
});

import { copyImageToClipboard, downloadImage, fetchFileBytes } from './imageActions';

const clicked: { href: string; download: string }[] = [];

beforeEach(() => {
    clicked.length = 0;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ href: this.href, download: this.download });
    });
    URL.createObjectURL = vi.fn(() => 'blob:saved');
    URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('downloadImage', () => {
    it('saves a local image straight from its object URL', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);

        await downloadImage({ url: 'blob:local', name: 'a.png' });

        expect(fetch).not.toHaveBeenCalled();
        expect(clicked).toEqual([{ href: 'blob:local', download: 'a.png' }]);
    });

    it('fetches a remote image first, so the save does not navigate away, and names it by its type', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'image/jpeg' }) }))
        );

        await downloadImage({ url: 'https://storage.example/o?sig=1', name: 'image-1' });

        expect(clicked).toEqual([{ href: 'blob:saved', download: 'image-1.jpg' }]);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:saved');
    });

    it('names a nameless document by its type too', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'application/pdf' }) }))
        );

        await downloadImage({ url: 'https://storage.example/o', name: 'file' });

        expect(clicked).toEqual([{ href: 'blob:saved', download: 'file.pdf' }]);
    });

    it('rejects without clicking anything when the remote image cannot be fetched', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: false, blob: async () => new Blob() }))
        );

        await expect(downloadImage({ url: 'https://storage.example/o', name: 'image-1' })).rejects.toThrow();
        expect(clicked).toEqual([]);
    });

    it('fetches without the page cookies', async () => {
        const fetch = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) }));
        vi.stubGlobal('fetch', fetch);

        await downloadImage({ url: 'https://storage.example/o', name: 'image-1' });

        expect(fetch).toHaveBeenCalledWith(
            'https://storage.example/o',
            expect.objectContaining({ credentials: 'omit' })
        );
    });

    it('fetches past the HTTP cache, where the tile or viewer left a copy the save cannot read', async () => {
        const fetch = vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) }));
        vi.stubGlobal('fetch', fetch);

        await downloadImage({ url: 'https://storage.example/o', name: 'image-1' });

        expect(fetch).toHaveBeenCalledWith('https://storage.example/o', expect.objectContaining({ cache: 'no-store' }));
    });

    it('refuses an address an image cannot come from, fetching nothing', async () => {
        const fetch = vi.fn();
        vi.stubGlobal('fetch', fetch);

        await expect(downloadImage({ url: 'http://internal.example/o', name: 'image-1' })).rejects.toThrow();
        await expect(downloadImage({ url: 'data:text/html,<b>x</b>', name: 'image-1' })).rejects.toThrow();
        expect(fetch).not.toHaveBeenCalled();
        expect(clicked).toEqual([]);
    });
});

describe('copyImageToClipboard', () => {
    it('rejects on an error answer instead of decoding the error page', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: false, blob: async () => new Blob(['<html>']) }))
        );

        await expect(copyImageToClipboard('https://storage.example/o')).rejects.toThrow('file fetch failed');
    });

    it("writes the PNG through the host's image clipboard", async () => {
        const png = new Blob(['png'], { type: 'image/png' });
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: true, status: 200, blob: async () => png }))
        );
        const write = vi.fn(async () => undefined);
        clipboard.current = { write };

        await copyImageToClipboard('https://storage.example/o');

        expect(write).toHaveBeenCalledWith(png);
        clipboard.current = null;
    });

    it('refuses where the host has no image clipboard', async () => {
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob(['png'], { type: 'image/png' }) }))
        );
        clipboard.current = null;

        await expect(copyImageToClipboard('https://storage.example/o')).rejects.toThrow(
            'the host has no image clipboard'
        );
    });
});

describe('fetchFileBytes', () => {
    it('asks for only the start when told how much is wanted', async () => {
        const fetch = vi.fn(async () => ({ ok: true, status: 206, blob: async () => new Blob(['x']) }));
        vi.stubGlobal('fetch', fetch);
        await fetchFileBytes('https://storage.example/o', undefined, 1024);
        expect(fetch).toHaveBeenCalledWith(
            'https://storage.example/o',
            expect.objectContaining({ headers: { Range: 'bytes=0-1023' } })
        );
    });

    it('stops reading a whole-file answer once it has enough', async () => {
        const cancel = vi.fn();
        let sent = 0;
        const body = new ReadableStream<Uint8Array>({
            pull: controller => {
                sent += 1;
                controller.enqueue(new Uint8Array(600));
            },
            cancel,
        });
        vi.stubGlobal(
            'fetch',
            vi.fn(async () => ({ ok: true, status: 200, body }))
        );

        const blob = await fetchFileBytes('https://storage.example/o', undefined, 1000);

        expect(blob.size).toBe(1200);
        expect(cancel).toHaveBeenCalled();
        expect(sent).toBeLessThan(5);
    });

    it('refuses an address that is not https', async () => {
        await expect(fetchFileBytes('http://storage.example/o')).rejects.toThrow('file address refused');
    });
});
