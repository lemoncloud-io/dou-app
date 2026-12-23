import { imageBase64Of, pushAvatarFile, PushAvatarStore } from './PushAvatarStore';
import { createPushAvatarSyncRunner, signedInUidsFromVault, syncPushAvatars } from './pushAvatarSync';
import type { PushAvatarProfileRow } from './pushAvatarSync';
import type { PushAvatarFileEntry, PushAvatarFs } from './PushAvatarStore';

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

const setup = (maxTotalBytes?: number) => {
    const memory = memoryFs();
    const store = new PushAvatarStore(memory.fs, { schedule: () => undefined, maxTotalBytes });
    return { ...memory, store };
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
