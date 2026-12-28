import { PUSH_AVATAR_REFUSED_FOR_MS, PUSH_AVATAR_REQUESTS, PushAvatarUploads } from './PushAvatarUploads';
import type { PushAvatarUploadsDeps } from './PushAvatarUploads';
import type { PushAvatarWanted } from './PushAvatarStore';

const wantedOf = (uploadId: string, cid = 'c1'): PushAvatarWanted => ({
    file: `/${cid}/${uploadId}`,
    cid,
    uid: 'me',
    uploadId,
    evicts: true,
});

const setup = (
    wanted: PushAvatarWanted[],
    overrides: Partial<Pick<PushAvatarUploadsDeps, 'download' | 'read'>> = {}
) => {
    let left = wanted;
    let clock = 0;
    const kept: string[] = [];
    const store = {
        wanted: () => left,
        putUpload: jest.fn(async (item: PushAvatarWanted) => {
            kept.push(`${item.cid}/${item.uploadId}`);
            left = left.filter(other => other !== item);
            return true;
        }),
    };
    const deps = {
        store,
        canRead: jest.fn((_cid: string, _uid: string) => true),
        read: jest.fn(
            overrides.read ??
                (async (cid: string, uploadId: string): Promise<string | undefined> => `signed:${cid}/${uploadId}`)
        ),
        download: jest.fn(
            overrides.download ?? (async (_url: string) => ({ status: 200, base64: 'AAAA' as string | null }))
        ),
        isForeground: jest.fn(() => true),
        now: () => clock,
    };
    const uploads = new PushAvatarUploads(deps);
    const run = async () => {
        uploads.pump();
        await uploads.idle();
    };
    return { uploads, deps, store, kept, run, pass: (ms: number) => (clock += ms) };
};

describe('PushAvatarUploads', () => {
    it('reads each upload on its own server and keeps its bytes', async () => {
        const { run, deps, store, kept } = setup([wantedOf('7', 'c1'), wantedOf('7', 'c2')]);
        await run();
        expect(deps.read.mock.calls).toEqual([
            ['c1', '7'],
            ['c2', '7'],
        ]);
        expect(kept).toEqual(['c1/7', 'c2/7']);
        expect(store.putUpload).toHaveBeenCalledWith(expect.objectContaining({ uploadId: '7' }), 'AAAA');
    });

    it('receives a few at a time', async () => {
        let running = 0;
        let most = 0;
        const { run, kept } = setup(
            Array.from({ length: 12 }, (_, i) => wantedOf(`${i}`)),
            {
                download: async () => {
                    most = Math.max(most, ++running);
                    await new Promise(resolve => setTimeout(resolve, 1));
                    running--;
                    return { status: 200, base64: 'AAAA' };
                },
            }
        );
        await run();
        expect(kept).toHaveLength(12);
        expect(most).toBe(PUSH_AVATAR_REQUESTS);
    });

    it('sends nothing in the background and stops when the app leaves the front', async () => {
        const { uploads, run, deps, kept } = setup([wantedOf('1'), wantedOf('2'), wantedOf('3'), wantedOf('4')]);
        deps.isForeground.mockReturnValue(false);
        await run();
        expect(deps.read).not.toHaveBeenCalled();

        deps.isForeground.mockReturnValue(true);
        deps.download.mockImplementation(async () => {
            deps.isForeground.mockReturnValue(false);
            return { status: 200, base64: 'AAAA' };
        });
        await run();
        expect(kept.length).toBeLessThanOrEqual(PUSH_AVATAR_REQUESTS);

        deps.isForeground.mockReturnValue(true);
        deps.download.mockResolvedValue({ status: 200, base64: 'AAAA' });
        uploads.retry();
        await uploads.idle();
        expect(kept).toHaveLength(4);
    });

    it('does not download once the app went to the background while the address was read', async () => {
        const { run, deps } = setup([wantedOf('1')]);
        deps.read.mockImplementation(async () => {
            deps.isForeground.mockReturnValue(false);
            return 'signed:1';
        });
        await run();
        expect(deps.download).not.toHaveBeenCalled();
    });

    it('waits for a cloud that has no connection without holding up the others', async () => {
        const { run, deps, kept } = setup([wantedOf('1', 'closed'), wantedOf('2', 'open')]);
        deps.canRead.mockImplementation(cid => cid === 'open');
        await run();
        expect(kept).toEqual(['open/2']);
        deps.canRead.mockReturnValue(true);
        await run();
        expect(kept).toEqual(['open/2', 'closed/1']);
    });

    it('reads the address once more when it has expired', async () => {
        const { run, deps, kept } = setup([wantedOf('1')]);
        deps.download.mockResolvedValueOnce({ status: 403, base64: null });
        await run();
        expect(deps.read).toHaveBeenCalledTimes(2);
        expect(kept).toEqual(['c1/1']);
    });

    it.each([
        ['the server refuses the read', { read: jest.fn().mockRejectedValue(new Error('404 NOT FOUND')) }],
        [
            'the server refuses the read by code',
            { read: jest.fn().mockRejectedValue(Object.assign(new Error('no'), { errorCode: 403 })) },
        ],
        ['the upload has no address', { read: jest.fn().mockResolvedValue(undefined) }],
        ['the address answers no image', { download: jest.fn().mockResolvedValue({ status: 200, base64: null }) }],
    ])('does not ask again for ten minutes when %s', async (_name, overrides) => {
        const { uploads, run, deps, kept, pass } = setup([wantedOf('1')], overrides);
        await run();
        uploads.retry();
        await uploads.idle();
        expect(deps.read).toHaveBeenCalledTimes(1);
        expect(kept).toEqual([]);

        pass(PUSH_AVATAR_REFUSED_FOR_MS);
        await run();
        expect(deps.read).toHaveBeenCalledTimes(2);
    });

    it('does not receive a photo again and again when it cannot be written', async () => {
        const { run, deps, store } = setup([wantedOf('1')]);
        store.putUpload.mockResolvedValue(false);
        await run();
        await run();
        expect(deps.download).toHaveBeenCalledTimes(1);
    });

    it('tries a dropped transfer again on the next foreground, not in a loop', async () => {
        const { uploads, run, deps, kept } = setup([wantedOf('1')]);
        deps.download.mockRejectedValueOnce(new Error('Network request failed'));
        await run();
        await run();
        expect(deps.read).toHaveBeenCalledTimes(1);

        uploads.retry();
        await uploads.idle();
        expect(kept).toEqual(['c1/1']);
    });
});
