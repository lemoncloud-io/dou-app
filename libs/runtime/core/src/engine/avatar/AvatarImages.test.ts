import { avatarOf, type UploadedAvatar } from '@chatic/data-model';

import { AvatarImages, type AvatarBlob, type AvatarImageCache } from './AvatarImages';

let blobs = 0;

const LEGACY = 'data:image/jpeg;base64,OLD';
const MINUTE = 60_000;

const upload = (uploadId: string, cid = 'cloud-a'): UploadedAvatar =>
    avatarOf({ cid, uploadId, legacy: LEGACY }) as UploadedAvatar;

const memoryStore = () => ({ rows: new Map<string, { variant: string; blob: AvatarBlob }>() });

const cacheOver = ({ rows }: ReturnType<typeof memoryStore>): AvatarImageCache => {
    const shown = new Map<string, string>();
    const show = (key: string) => {
        const url = shown.get(key) ?? `blob:${++blobs}`;
        shown.set(key, url);
        return url;
    };
    return {
        peek: key => shown.get(key),
        retain: () => undefined,
        release: () => undefined,
        subscribe: () => () => undefined,
        lookup: async key => (rows.has(key) ? show(key) : null),
        put: async (key, variant, blob) => {
            rows.set(key, { variant, blob });
            return show(key);
        },
        invalidate: key => {
            shown.delete(key);
            rows.delete(key);
        },
    };
};

const image = (status = 200, type = 'image/jpeg') =>
    ({
        ok: status === 200,
        status,
        headers: { get: () => type },
        blob: async () => new Blob(['bytes'], { type }),
    }) as unknown as Response;

const setup = (store = memoryStore()) => {
    let clock = 0;
    let online = true;
    const cache = cacheOver(store);
    const read = jest.fn(async (cid: string, uploadId: string): Promise<string | undefined> => {
        return `https://signed.example/${cid}/${uploadId}`;
    });
    const fetchImage = jest.fn(async (_url: string): Promise<Response> => image());
    const images = new AvatarImages({ cache, read, fetch: fetchImage, now: () => clock, isOnline: () => online });
    return {
        ...store,
        images,
        read,
        fetchImage,
        advance: (ms: number) => (clock += ms),
        goOffline: () => (online = false),
    };
};

const show = (images: AvatarImages, avatar: UploadedAvatar, canRead = true) => {
    images.hold(avatar);
    return images.load(avatar, { canRead });
};

describe('AvatarImages', () => {
    it('keeps the same number on two servers as two images', async () => {
        const { images, read, rows } = setup();

        const a = await show(images, upload('7', 'cloud-a'));
        const b = await show(images, upload('7', 'cloud-b'));

        expect(a).not.toBe(b);
        expect(read.mock.calls).toEqual([
            ['cloud-a', '7'],
            ['cloud-b', '7'],
        ]);
        expect([...rows.keys()].sort()).toEqual(['cloud-a/7/avatar', 'cloud-b/7/avatar']);
    });

    it('never puts the signed address in the store', async () => {
        const { images, rows } = setup();

        await show(images, upload('7'));

        expect(rows.size).toBe(1);
        expect(JSON.stringify([...rows.entries()])).not.toContain('signed.example');
    });

    it('shows a kept image after a restart and offline without asking the server', async () => {
        const store = memoryStore();
        await show(setup(store).images, upload('7'));
        const restarted = setup(store);

        await expect(show(restarted.images, upload('7'), false)).resolves.toMatch(/^blob:/);

        expect(restarted.read).not.toHaveBeenCalled();
    });

    it('asks nothing while the server is not connected, and loads once it is', async () => {
        const { images, read } = setup();

        await expect(show(images, upload('7'), false)).resolves.toBeNull();
        expect(read).not.toHaveBeenCalled();

        await expect(images.load(upload('7'), { canRead: true })).resolves.toMatch(/^blob:/);
    });

    it('reads the address once more when it has expired, and only once', async () => {
        const { images, read, fetchImage } = setup();
        fetchImage.mockResolvedValueOnce(image(403));
        await expect(show(images, upload('7'))).resolves.toMatch(/^blob:/);
        expect(read).toHaveBeenCalledTimes(2);

        fetchImage.mockResolvedValue(image(403));
        await expect(show(images, upload('8'))).resolves.toBeNull();
        expect(read).toHaveBeenCalledTimes(4);
    });

    it.each([
        ['a refusal by code', Object.assign(new Error('no'), { errorCode: 403 })],
        ['a missing upload by message', new Error('404 NOT FOUND - upload/7')],
        ['a shell without the method', Object.assign(new Error('x'), { code: 'RUNTIME_NOT_AVAILABLE' })],
    ])('does not ask again for ten minutes after %s', async (_name, error) => {
        const { images, read, advance } = setup();
        read.mockRejectedValueOnce(error);

        await expect(show(images, upload('7'))).resolves.toBeNull();
        advance(9 * MINUTE);
        await expect(show(images, upload('7'))).resolves.toBeNull();
        expect(read).toHaveBeenCalledTimes(1);

        advance(2 * MINUTE);
        await expect(show(images, upload('7'))).resolves.toMatch(/^blob:/);
    });

    it('asks again right away after a dropped connection', async () => {
        const { images, read } = setup();
        read.mockRejectedValueOnce(new Error('socket closed'));

        await expect(show(images, upload('7'))).resolves.toBeNull();
        await expect(show(images, upload('7'))).resolves.toMatch(/^blob:/);
    });

    it('draws the signed address when the page may not fetch the bytes, until that fails too', async () => {
        const { images, fetchImage, rows, read } = setup();
        fetchImage.mockRejectedValue(new TypeError('Failed to fetch'));

        await expect(show(images, upload('7'))).resolves.toBe('https://signed.example/cloud-a/7');
        expect(images.peek(upload('7'))).toBe('https://signed.example/cloud-a/7');
        expect(rows.size).toBe(0);

        images.reject(upload('7'));
        expect(images.peek(upload('7'))).toBeUndefined();
        await expect(show(images, upload('7'))).resolves.toBeNull();
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('does not draw an address it could not reach because the device is offline', async () => {
        const { images, fetchImage, goOffline } = setup();
        fetchImage.mockRejectedValue(new TypeError('Failed to fetch'));
        goOffline();

        await expect(show(images, upload('7'))).resolves.toBeNull();
    });

    it('asks once for one image and keeps four requests open per server', async () => {
        const { images, read } = setup();
        const answers: (() => void)[] = [];
        read.mockImplementation(
            (cid, uploadId) =>
                new Promise(resolve => answers.push(() => resolve(`https://signed.example/${cid}/${uploadId}`)))
        );
        const settle = () => new Promise(resolve => setTimeout(resolve, 0));

        const loads = Array.from({ length: 100 }, (_, i) => show(images, upload(String(i % 50))));
        const other = show(images, upload('1', 'cloud-b'));
        await settle();
        expect(read.mock.calls.filter(([cid]) => cid === 'cloud-a')).toHaveLength(4);
        expect(read.mock.calls.filter(([cid]) => cid === 'cloud-b')).toHaveLength(1);

        while (answers.length) {
            answers.splice(0).forEach(answer => answer());
            await settle();
        }
        await Promise.all([...loads, other]);
        expect(read).toHaveBeenCalledTimes(51);
    });

    it('drops a waiting request whose image has left the screen', async () => {
        const { images, read } = setup();
        const answers: (() => void)[] = [];
        read.mockImplementation(() => new Promise(resolve => answers.push(() => resolve('https://signed.example/x'))));
        const settle = () => new Promise(resolve => setTimeout(resolve, 0));
        const running = ['1', '2', '3', '4'].map(id => show(images, upload(id)));
        await settle();

        const leave = images.hold(upload('5'));
        const waiting = images.load(upload('5'), { canRead: true });
        await settle();
        leave();
        answers.splice(0).forEach(answer => answer());

        await expect(waiting).resolves.toBeNull();
        await Promise.all(running);
        expect(read).toHaveBeenCalledTimes(4);
    });

    it('shows an uploaded file without reading it back', async () => {
        const { images, read, rows } = setup();

        await images.put('cloud-a', '7', new File(['x'], 'face.jpg', { type: 'image/jpeg' }));

        expect(images.peek(upload('7'))).toMatch(/^blob:/);
        await show(images, upload('7'));
        expect(read).not.toHaveBeenCalled();
        expect(rows.has('cloud-a/7/avatar')).toBe(true);
    });
});
