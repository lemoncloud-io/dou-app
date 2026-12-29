import { UserLocalDataSource } from './UserLocalDataSource';
import { createPartitionedMemoryStorage } from '../testing';

describe('UserLocalDataSource', () => {
    const contextProvider = {
        current: { cid: 'cloud-a', sid: 'site-1', uid: 'me' },
        getContext() {
            return this.current;
        },
        setContext(context: any) {
            this.current = context;
        },
    };

    it('filters channel members by membership in the mapped channelIds', async () => {
        const storage = createPartitionedMemoryStorage('user');
        const dataSource = new UserLocalDataSource(contextProvider as any, storage);

        await dataSource.cacheWriteMany([
            { id: 'u1', channelIds: ['ch-1'], name: 'Direct' } as any,
            { id: 'u2', channelIds: ['ch-1'], name: 'Nested' } as any,
            { id: 'u3', channelIds: ['ch-2'], name: 'Other' } as any,
        ]);

        const result = await dataSource.cacheReadList({ channelId: 'ch-1' } as any);

        expect(result?.list.map(item => item.id)).toEqual(['u1', 'u2']);
    });

    it('reads multiple users by id in one call so higher-level assemblers can hydrate batched lookups', async () => {
        const storage = createPartitionedMemoryStorage('user');
        const dataSource = new UserLocalDataSource(contextProvider as any, storage);

        await dataSource.cacheWriteMany([{ id: 'u1', name: 'One' } as any, { id: 'u2', name: 'Two' } as any]);

        const users = await dataSource.cacheReadMany(['u1', 'u2']);

        expect(users.map(user => user.id).sort()).toEqual(['u1', 'u2']);
    });

    it('drops ids that are not cached instead of returning holes, so callers can index by id', async () => {
        const storage = createPartitionedMemoryStorage('user');
        const dataSource = new UserLocalDataSource(contextProvider as any, storage);

        await dataSource.cacheWriteMany([{ id: 'u1', name: 'One' } as any]);

        const users = await dataSource.cacheReadMany(['u1', 'missing']);

        expect(users.map(user => user.id)).toEqual(['u1']);
    });

    it('tells the watcher of a room that somebody left it', async () => {
        const dataSource = new UserLocalDataSource(contextProvider, createPartitionedMemoryStorage('user'));
        await dataSource.cacheWriteMany([
            { id: 'u1', channelIds: ['ch-1'] },
            { id: 'u2', channelIds: ['ch-1'] },
        ]);
        const next = () =>
            new Promise<string[]>(resolve => {
                seen = ids => resolve(ids);
            });
        let seen: (ids: string[]) => void = () => undefined;
        const first = next();
        const stop = dataSource.observeList({ channelId: 'ch-1' }, result =>
            seen((result?.list ?? []).map(user => user.id))
        );
        expect(await first).toEqual(['u1', 'u2']);

        const second = next();
        await dataSource.cacheSetChannelMembers('ch-1', ['u2']);
        expect(await second).toEqual(['u2']);
        stop();
    });
});
