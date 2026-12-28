import { imageBase64Of, PUSH_AVATAR_MAX_FILE_BYTES, pushAvatarFile, PushAvatarStore } from './PushAvatarStore';
import { createPushAvatarSyncRunner, signedInUidsFromVault, syncPushAvatars } from './pushAvatarSync';
import type { PushAvatarProfileRow } from './pushAvatarSync';
import type { PushAvatarFileEntry, PushAvatarFs, PushAvatarStoreOptions } from './PushAvatarStore';

const ROOT = '/group';

const memoryFs = () => {
    const files = new Map<string, { base64: string; mtimeMs: number }>();
    let clock = 0;
    const writes: string[] = [];
    const isUnder = (path: string, dir: string) => path.startsWith(`${dir}/`);
    const fs: PushAvatarFs = {
        root: async () => ROOT,
        exists: async path => files.has(path) || [...files.keys()].some(file => isUnder(file, path)),
        mkdir: async () => undefined,
        readBase64: async path => files.get(path)?.base64 ?? '',
        writeBase64: async (path, base64) => {
            writes.push(path);
            files.set(path, { base64, mtimeMs: ++clock });
        },
        readText: async path => Buffer.from(files.get(path)?.base64 ?? '', 'base64').toString(),
        writeText: async (path, text) => {
            files.set(path, { base64: Buffer.from(text).toString('base64'), mtimeMs: ++clock });
        },
        move: async (from, to) => {
            const file = files.get(from);
            if (!file) throw new Error(`no file at ${from}`);
            if (files.has(to)) throw new Error(`a file is already at ${to}`);
            files.delete(from);
            files.set(to, file);
        },
        unlink: async path => {
            for (const file of [...files.keys()]) if (file === path || isUnder(file, path)) files.delete(file);
        },
        readDir: async path => {
            const children = new Map<string, PushAvatarFileEntry>();
            for (const [file, value] of files) {
                if (!isUnder(file, path)) continue;
                const [name, ...rest] = file.slice(path.length + 1).split('/');
                const child = `${path}/${name}`;
                children.set(child, {
                    path: child,
                    size: rest.length ? 0 : Math.floor((value.base64.length * 3) / 4),
                    mtimeMs: value.mtimeMs,
                    isDirectory: rest.length > 0,
                });
            }
            return [...children.values()];
        },
        size: async path => {
            const file = files.get(path);
            if (!file) return null;
            const b64 = file.base64;
            return Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
        },
    };
    return { fs, files, writes };
};

const image = (body: string) => `data:image/png;base64,${Buffer.from(body).toString('base64')}`;
const sender = (userId: string, body = userId) => ({ sid: 's1', userId, thumbnail: image(body) });

const setup = (maxTotalBytes?: number, options: PushAvatarStoreOptions = {}) => {
    const memory = memoryFs();
    const store = new PushAvatarStore(memory.fs, { schedule: () => undefined, maxTotalBytes, ...options });
    const faceAt = (file: string) => {
        const kept = memory.files.get(file);
        return kept ? Buffer.from(kept.base64, 'base64').toString() : null;
    };
    return { ...memory, store, faceAt };
};

describe('PushAvatarStore', () => {
    it('writes the decoded photo at the hashed path the extension reads', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [sender('u2', 'face')]);

        const file = pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u2');
        expect(files.get(file)?.base64).toBe(Buffer.from('face').toString('base64'));
        expect(file.split('/').slice(3)).toEqual([
            expect.stringMatching(/^[0-9a-f]{64}$/),
            expect.stringMatching(/^[0-9a-f]{64}$/),
            expect.stringMatching(/^[0-9a-f]{64}$/),
        ]);
    });

    it('names the folders the way both readers of a push do', () => {
        expect(pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u2')).toBe(
            [
                ROOT,
                'push-avatars',
                '2744ccd10c7533bd736ad890f9dd5cab2adb27b07d500b9493f29cdc420cb2e0',
                'd0f631ca1ddba8db3bcfcb9e057cdc98d0379f1bee00e75a545147a27dadd982',
                'e27a03705218d2f9e0772dd9112bbd1031183ab42c1d0f9931cc5539ad0c3f8d',
            ].join('/')
        );
    });

    it('does not rewrite the same photo', async () => {
        const { store, writes } = setup();
        await store.put('c1', 'me', [sender('u2')]);
        await store.put('c1', 'me', [sender('u2')]);
        expect(writes).toHaveLength(1);

        await store.put('c1', 'me', [sender('u2', 'new face')]);
        expect(writes).toHaveLength(2);
    });

    it('removes the copy when the photo goes away or is not an image', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [sender('u2')]);
        await store.put('c1', 'me', [{ sid: 's1', userId: 'u2', thumbnail: '' }]);
        expect(files.size).toBe(0);

        await store.put('c1', 'me', [sender('u2')]);
        await store.put('c1', 'me', [{ sid: 's1', userId: 'u2', thumbnail: 'https://cdn.example.com/a.png' }]);
        expect(files.size).toBe(0);
    });

    it('removes a deleted profile', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [sender('u2'), sender('u3')]);
        await store.remove('c1', 'me', [{ sid: 's1', userId: 'u2' }]);
        expect([...files.keys()]).toEqual([pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u3')]);
    });

    it('clears one account, one cloud, or everything', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [sender('u2')]);
        await store.put('c2', 'me', [sender('u2')]);
        await store.put('c1', 'other', [sender('u2')]);

        await store.clear({ cid: 'c2', uid: 'me' });
        expect(files.has(pushAvatarFile(ROOT, 'me', 'c2', 's1', 'u2'))).toBe(false);
        expect(files.size).toBe(2);

        await store.clear({ uid: 'me' });
        expect([...files.keys()]).toEqual([pushAvatarFile(ROOT, 'other', 'c1', 's1', 'u2')]);

        await store.put('c1', 'me', [sender('u2')]);
        await store.clear({ cid: 'c1' });
        expect(files.size).toBe(0);

        await store.put('c1', 'me', [sender('u2')]);
        await store.clear();
        expect(files.size).toBe(0);
    });

    it('trims the least recently used copies past the cap', async () => {
        const { store, files } = setup(12);
        await store.put('c1', 'me', [sender('u1', 'aaaaaa'), sender('u2', 'bbbbbb'), sender('u3', 'cccccc')]);
        await store.trim();
        expect([...files.keys()].sort()).toEqual(
            [pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u2'), pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u3')].sort()
        );
    });

    it('swallows file errors so the profile write never fails', async () => {
        const onError = jest.fn();
        const { fs } = memoryFs();
        const store = new PushAvatarStore(
            {
                ...fs,
                writeBase64: async () => {
                    throw new Error('disk full');
                },
            },
            { onError, schedule: () => undefined }
        );
        await expect(store.put('c1', 'me', [sender('u2')])).resolves.toBeUndefined();
        expect(onError).toHaveBeenCalledWith('put', expect.any(Error));
    });

    it('accepts only base64 image data URLs', () => {
        expect(imageBase64Of(image('x'))).toBe(Buffer.from('x').toString('base64'));
        expect(imageBase64Of(undefined)).toBeNull();
        expect(imageBase64Of('data:text/plain;base64,eA==')).toBeNull();
        expect(imageBase64Of('data:image/png;base64,not base64!')).toBeNull();
        expect(imageBase64Of('https://cdn.example.com/a.png')).toBeNull();
    });
});

describe('PushAvatarStore with uploaded photos', () => {
    const FILE = pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u2');
    const uploaded = (uploadId: string | null | undefined, body?: string) => ({
        sid: 's1',
        userId: 'u2',
        uploadId,
        thumbnail: body === undefined ? undefined : image(body),
    });
    const bytes = (body: string) => Buffer.from(body).toString('base64');
    const receive = async (store: PushAvatarStore, body: string) => {
        for (const wanted of store.wanted()) await store.putUpload(wanted, bytes(body));
    };

    it('shows the older photo until the upload arrives, then the upload', async () => {
        const { store, faceAt } = setup();
        await store.put('c1', 'me', [uploaded('7', 'older')]);
        expect(faceAt(FILE)).toBe('older');
        expect(store.wanted()).toEqual([expect.objectContaining({ cid: 'c1', uid: 'me', uploadId: '7' })]);

        await receive(store, 'newer');
        expect(faceAt(FILE)).toBe('newer');
        expect(store.wanted()).toEqual([]);
    });

    it('has no copy while an upload with no older photo is on its way', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [uploaded('7')]);
        expect(files.size).toBe(0);
    });

    it('does not ask again for an upload it holds', async () => {
        const { store, faceAt } = setup();
        await store.put('c1', 'me', [uploaded('7', 'older')]);
        await receive(store, 'newer');
        await store.put('c1', 'me', [uploaded('7', 'older')]);
        expect(store.wanted()).toEqual([]);
        expect(faceAt(FILE)).toBe('newer');
    });

    it('replaces the copy when the person picks another photo', async () => {
        const { store, faceAt } = setup();
        await store.put('c1', 'me', [uploaded('7', 'older')]);
        await receive(store, 'first upload');
        await store.put('c1', 'me', [uploaded('8', 'older')]);
        expect(faceAt(FILE)).toBe('older');
        await receive(store, 'second upload');
        expect(faceAt(FILE)).toBe('second upload');
    });

    it('keeps the same id of two servers apart', async () => {
        const { store, faceAt } = setup();
        await store.put('c1', 'me', [uploaded('7')]);
        await store.put('c2', 'me', [uploaded('7')]);
        expect(store.wanted().map(wanted => wanted.cid)).toEqual(['c1', 'c2']);
        for (const wanted of store.wanted()) await store.putUpload(wanted, bytes(`face on ${wanted.cid}`));
        expect(faceAt(FILE)).toBe('face on c1');
        expect(faceAt(pushAvatarFile(ROOT, 'me', 'c2', 's1', 'u2'))).toBe('face on c2');
    });

    it.each(['', null, undefined])('drops the upload once the id is %p and shows the older field', async empty => {
        const { store, files, faceAt } = setup();
        await store.put('c1', 'me', [uploaded('7', 'older')]);
        await receive(store, 'newer');
        await store.put('c1', 'me', [uploaded(empty, 'set by an older app')]);
        expect(faceAt(FILE)).toBe('set by an older app');
        expect(files.size).toBe(1);

        await store.put('c1', 'me', [uploaded(empty, '')]);
        expect(files.size).toBe(0);
    });

    it('drops an upload that arrives after the photo changed, went away or the account signed out', async () => {
        const { store, files, faceAt } = setup();
        await store.put('c1', 'me', [uploaded('7')]);
        const [stale] = store.wanted();
        await store.put('c1', 'me', [uploaded('8')]);
        await store.putUpload(stale, bytes('stale'));
        expect(faceAt(FILE)).toBeNull();

        const [changed] = store.wanted();
        await store.put('c1', 'me', [uploaded('')]);
        await store.putUpload(changed, bytes('stale'));
        expect(files.size).toBe(0);

        const endings = [
            () => store.clear(),
            () => store.clear({ uid: 'me' }),
            () => store.clear({ cid: 'c1' }),
            () => store.clear({ cid: 'c1', uid: 'me' }),
            () => store.dropAccountsExcept(new Set(['other'])),
            () => store.remove('c1', 'me', [uploaded('9')]),
        ];
        for (const end of endings) {
            await store.put('c1', 'me', [uploaded('9')]);
            const [late] = store.wanted();
            await end();
            expect(store.wanted()).toEqual([]);
            await store.putUpload(late, bytes('late'));
            expect(files.size).toBe(0);
        }
    });

    it('removes everything it keeps for an upload', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [uploaded('7')]);
        await receive(store, 'newer');
        await store.remove('c1', 'me', [uploaded('7')]);
        expect(files.size).toBe(0);
    });

    it('asks again after its copy was trimmed, and trims the copy with its id', async () => {
        const { store, files } = setup(4);
        await store.put('c1', 'me', [uploaded('7')]);
        await receive(store, 'over the cap');
        await store.trim();
        expect(files.size).toBe(0);
        await store.put('c1', 'me', [uploaded('7')]);
        expect(store.wanted()).toHaveLength(1);
    });

    it('says when the photo could not be written, and leaves nothing half-written behind', async () => {
        const memory = memoryFs();
        const onError = jest.fn();
        const move = jest.fn().mockRejectedValue(new Error('disk full'));
        const store = new PushAvatarStore({ ...memory.fs, move }, { schedule: () => undefined, onError });
        await store.put('c1', 'me', [uploaded('7')]);
        await expect(store.putUpload(store.wanted()[0], bytes('newer'))).resolves.toBe(false);
        expect(onError).toHaveBeenCalledWith('upload', expect.any(Error));

        await store.remove('c1', 'me', [uploaded('7')]);
        expect(memory.files.size).toBe(0);
    });

    it('signs out past the profiles still waiting to be written', async () => {
        const { store, files, writes } = setup();
        void store.put('c1', 'me', [uploaded('7', 'older'), sender('u3')]);
        await store.clear();
        expect(writes).toEqual([]);
        expect(files.size).toBe(0);
        expect(store.wanted()).toEqual([]);
    });

    it('keeps only uploads where the older photo is read from the database', async () => {
        const { store, files, faceAt } = setup(undefined, { keepsThumbnails: false });
        await store.put('c1', 'me', [uploaded(undefined, 'older'), uploaded('7', 'older')]);
        expect(files.size).toBe(0);
        await receive(store, 'newer');
        expect(faceAt(FILE)).toBe('newer');
        await store.put('c1', 'me', [uploaded('', 'older')]);
        expect(files.size).toBe(0);
    });

    describe('during the foreground sync', () => {
        const sync = (store: PushAvatarStore, profile: PushAvatarProfileRow['profile']) =>
            syncPushAvatars({
                store,
                signedInUids: async () => new Set(['me']),
                profileRows: async (_uids, offset) => (offset ? [] : [{ cid: 'c1', uid: 'me', profile }]),
                pause: async () => undefined,
            });

        it('fills the older photo right after an update and asks for the upload', async () => {
            const { store, faceAt } = setup();
            await sync(store, uploaded('7', 'older'));
            expect(faceAt(FILE)).toBe('older');
            await receive(store, 'newer');
            await sync(store, uploaded('7', 'older'));
            expect(faceAt(FILE)).toBe('newer');
            expect(store.wanted()).toEqual([]);
        });

        it('replaces an upload by an older photo of the same size once the id is empty', async () => {
            const { store, faceAt } = setup();
            await sync(store, uploaded('7', 'aaaa'));
            await receive(store, 'bbbb');
            await sync(store, uploaded('', 'aaaa'));
            expect(faceAt(FILE)).toBe('aaaa');
        });

        it('does not download into a folder that is nearly full, but a changed photo still gets in', async () => {
            const { store } = setup(PUSH_AVATAR_MAX_FILE_BYTES - 1);
            await sync(store, uploaded('7'));
            expect(store.wanted()).toEqual([]);
            await store.put('c1', 'me', [uploaded('7')]);
            expect(store.wanted()).toHaveLength(1);
        });
    });
});

describe('syncPushAvatars', () => {
    const rowsOf = (rows: PushAvatarProfileRow[]) => async (uids: readonly string[], offset: number, limit: number) =>
        rows.filter(row => uids.includes(row.uid)).slice(offset, offset + limit);

    it('fills copies for signed-in rows that have none', async () => {
        const { store, files } = setup();
        await syncPushAvatars({
            store,
            signedInUids: async () => new Set(['me']),
            profileRows: rowsOf([
                { cid: 'c1', uid: 'me', profile: sender('u2', 'face') },
                { cid: 'c1', uid: 'me', profile: { sid: 's1', userId: 'u3', thumbnail: '' } },
                { cid: 'c1', uid: 'gone', profile: sender('u4') },
            ]),
            pause: async () => undefined,
        });
        expect([...files.keys()]).toEqual([pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u2')]);
    });

    it('rewrites a copy whose photo changed and leaves an unchanged one alone', async () => {
        const { store, writes } = setup();
        await store.put('c1', 'me', [sender('u2', 'old'), sender('u3', 'same')]);
        writes.length = 0;
        await syncPushAvatars({
            store,
            signedInUids: async () => new Set(['me']),
            profileRows: rowsOf([
                { cid: 'c1', uid: 'me', profile: sender('u2', 'a newer photo') },
                { cid: 'c1', uid: 'me', profile: sender('u3', 'same') },
            ]),
            pause: async () => undefined,
        });
        expect(writes).toEqual([pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u2')]);
    });

    it('stops filling at the size cap', async () => {
        const { store, files } = setup(8);
        await syncPushAvatars({
            store,
            signedInUids: async () => new Set(['me']),
            profileRows: rowsOf([
                { cid: 'c1', uid: 'me', profile: sender('u1', 'aaaaaa') },
                { cid: 'c1', uid: 'me', profile: sender('u2', 'bbbbbb') },
            ]),
            pause: async () => undefined,
        });
        expect(files.size).toBe(1);
    });

    it('pages through many rows', async () => {
        const { store, files } = setup();
        const rows = Array.from({ length: 45 }, (_, i) => ({ cid: 'c1', uid: 'me', profile: sender(`u${i}`) }));
        const pause = jest.fn(async () => undefined);
        await syncPushAvatars({ store, signedInUids: async () => new Set(['me']), profileRows: rowsOf(rows), pause });
        expect(files.size).toBe(45);
        expect(pause).toHaveBeenCalledTimes(2);
    });

    it('drops the folders of accounts that are no longer signed in', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [sender('u2')]);
        await store.put('c1', 'old account', [sender('u2')]);
        await syncPushAvatars({
            store,
            signedInUids: async () => new Set(['me']),
            profileRows: async () => [],
        });
        expect([...files.keys()]).toEqual([pushAvatarFile(ROOT, 'me', 'c1', 's1', 'u2')]);
    });

    it('keeps every folder while no signed-in account is found', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [sender('u2')]);
        await syncPushAvatars({ store, signedInUids: async () => new Set(), profileRows: async () => [] });
        expect(files.size).toBe(1);
    });

    it('touches nothing while the signed-in accounts are unknown', async () => {
        const { store, files } = setup();
        await store.put('c1', 'me', [sender('u2')]);
        const profileRows = jest.fn();
        await syncPushAvatars({ store, signedInUids: async () => null, profileRows });
        expect(files.size).toBe(1);
        expect(profileRows).not.toHaveBeenCalled();
    });

    it('runs one sync at a time', async () => {
        const { store } = setup();
        let release: () => void = () => undefined;
        const signedInUids = jest.fn(
            () => new Promise<ReadonlySet<string> | null>(resolve => (release = () => resolve(null)))
        );
        const run = createPushAvatarSyncRunner(() => ({ store, signedInUids, profileRows: async () => [] }), jest.fn());
        const first = run();
        const second = run();
        release();
        await Promise.all([first, second]);
        expect(signedInUids).toHaveBeenCalledTimes(1);
    });
});

describe('signedInUidsFromVault', () => {
    it('reads the relay, current and cached cloud tokens', () => {
        const uids = signedInUidsFromVault({
            'chatic-relay-token': JSON.stringify({ id: 'relay-user' }),
            'chatic-cloud-token': JSON.stringify({ uid: 'cloud-a-user' }),
            'chatic-cloud-token-cache': JSON.stringify({
                a: { cloudToken: { uid: 'cloud-a-user' } },
                b: { cloudToken: { id: 'cloud-b-user' } },
            }),
        });
        expect([...uids].sort()).toEqual(['cloud-a-user', 'cloud-b-user', 'relay-user']);
    });

    it('is empty once signed out and ignores unreadable or default values', () => {
        expect(signedInUidsFromVault({}).size).toBe(0);
        expect(
            signedInUidsFromVault({
                'chatic-relay-token': 'not json',
                'chatic-cloud-token': JSON.stringify({ uid: 'default' }),
            }).size
        ).toBe(0);
    });
});
