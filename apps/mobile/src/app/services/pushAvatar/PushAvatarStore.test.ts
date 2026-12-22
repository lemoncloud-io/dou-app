import { imageBase64Of, pushAvatarFile, PushAvatarStore } from './PushAvatarStore';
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
