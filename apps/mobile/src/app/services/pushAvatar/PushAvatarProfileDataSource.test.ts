import type { CacheProfileView, ProfileQueryOptions } from '@chatic/bridge-messages';
import type { ICacheDataSource } from '@chatic/db-sqlite';

import { PushAvatarProfileDataSource } from './PushAvatarProfileDataSource';
import type { PushAvatarStore } from './PushAvatarStore';

const profile = { id: 's1@u2', sid: 's1', userId: 'u2', thumbnail: 'data:image/png;base64,AAAA' } as CacheProfileView;

const setup = () => {
    const inner: jest.Mocked<ICacheDataSource<CacheProfileView, ProfileQueryOptions>> = {
        fetch: jest.fn(),
        fetchMany: jest.fn().mockResolvedValue([profile]),
        fetchAll: jest.fn(),
        save: jest.fn().mockResolvedValue(undefined),
        saveAll: jest.fn().mockResolvedValue(undefined),
        remove: jest.fn().mockResolvedValue(undefined),
        removeAll: jest.fn().mockResolvedValue(undefined),
        clear: jest.fn().mockResolvedValue(undefined),
    };
    const store = {
        put: jest.fn().mockResolvedValue(undefined),
        remove: jest.fn().mockResolvedValue(undefined),
        clear: jest.fn().mockResolvedValue(undefined),
    };
    const source = new PushAvatarProfileDataSource(inner, store as unknown as PushAvatarStore);
    return { inner, store, source };
};

describe('PushAvatarProfileDataSource', () => {
    it('mirrors saved profiles under the row scope', async () => {
        const { inner, store, source } = setup();
        await source.save('s1@u2', profile, 'c1', 'me');
        await source.saveAll([{ id: 's1@u2', data: profile }], 'c1', 'me');

        expect(inner.save).toHaveBeenCalledWith('s1@u2', profile, 'c1', 'me');
        expect(store.put).toHaveBeenCalledTimes(2);
        expect(store.put).toHaveBeenLastCalledWith('c1', 'me', [profile]);
    });

    it('reads a removed row first so its copy can be found', async () => {
        const { inner, store, source } = setup();
        await source.remove('s1@u2', 'c1', 'me');

        expect(inner.fetchMany).toHaveBeenCalledWith(['s1@u2'], 'c1', 'me');
        expect(inner.removeAll).toHaveBeenCalledWith(['s1@u2'], 'c1', 'me');
        expect(store.remove).toHaveBeenCalledWith('c1', 'me', [profile]);
    });

    it('clears copies in the same scope as the rows', async () => {
        const { store, source } = setup();
        await source.clear('c1', 'me');
        await source.clear();

        expect(store.clear).toHaveBeenNthCalledWith(1, { cid: 'c1', uid: 'me' });
        expect(store.clear).toHaveBeenNthCalledWith(2, { cid: undefined, uid: undefined });
    });

    it('does not mirror when the row write fails', async () => {
        const { inner, store, source } = setup();
        inner.save.mockRejectedValueOnce(new Error('locked'));
        await expect(source.save('s1@u2', profile, 'c1', 'me')).rejects.toThrow('locked');
        expect(store.put).not.toHaveBeenCalled();
    });
});
