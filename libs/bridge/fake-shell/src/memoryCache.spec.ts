import { MemoryCache } from './memoryCache';

const scope = { cid: 'c1', uid: 'u1' };

describe('MemoryCache', () => {
    it('lists chats newest first below a cursor, scoped by cloud and user', async () => {
        const cache = new MemoryCache();
        cache.seed('chat', scope, [
            { id: 'a', channelId: 'ch', chatNo: 1 },
            { id: 'b', channelId: 'ch', chatNo: 2 },
            { id: 'c', channelId: 'ch', chatNo: 3 },
            { id: 'd', channelId: 'other', chatNo: 4 },
        ]);
        cache.seed('chat', { cid: 'c2', uid: 'u1' }, [{ id: 'e', channelId: 'ch', chatNo: 5 }]);

        const reply = await cache
            .handlers()
            .FetchAllCacheData?.(
                { type: 'chat', ...scope, query: { channelId: 'ch', cursorNo: 3, limit: 5 } } as never,
                {} as never
            );

        expect((reply as unknown as { items: Array<{ id: string }> }).items.map(row => row.id)).toEqual(['b', 'a']);
    });

    it('answers the last rows of many channels in one reply, as the app picks them', async () => {
        const cache = new MemoryCache();
        cache.seed('chat', scope, [
            { id: 'a:1', channelId: 'a', chatNo: 1 },
            { id: 'a:2', channelId: 'a', chatNo: 2 },
            { id: 'a:3', channelId: 'a', chatNo: 3, parentId: 'a:1' },
            { id: 'a:4', channelId: 'a', chatNo: 4, stereo: 'system' },
            { id: 'a:5', channelId: 'a', chatNo: 5, subType: 'reaction' },
            { id: 'b:1', channelId: 'b', chatNo: 1 },
            { id: 'b:sending', channelId: 'b', chatNo: 0, createdAt: 10 },
            { id: 'b:failed', channelId: 'b', chatNo: 0, createdAt: 20, isFailed: true },
            { id: 'c:1', channelId: 'c', chatNo: 1 },
        ]);

        const reply = await cache
            .handlers()
            .FetchLastChatsData?.(
                { type: 'chat', ...scope, channelIds: ['a', 'b', 'empty', 'a'] } as never,
                {} as never
            );

        const items = (reply as unknown as { items: Array<Record<string, { id: string } | null>> }).items;
        expect(items.map(row => [row['channelId'], row['lastNo'], row['item']?.id, row['activityItem']?.id])).toEqual([
            ['a', 5, 'a:2', 'a:3'],
            ['b', 1, 'b:sending', 'b:sending'],
            ['empty', 0, undefined, undefined],
        ]);
    });

    it('answers a global search across rooms, messages and places of one cloud, tagged by domain', async () => {
        const cache = new MemoryCache();
        cache.seed('chat', scope, [
            { id: 'ch:1', channelId: 'ch', chatNo: 1, content: 'Deploy at two' },
            { id: 'ch:2', channelId: 'ch', chatNo: 2, content: 'lunch?' },
        ]);
        cache.seed('channel', scope, [{ id: 'ch', name: 'deploy room' }]);
        cache.seed('chat', { cid: 'c2', uid: 'u1' }, [{ id: 'x:1', channelId: 'x', chatNo: 1, content: 'deploy' }]);

        const reply = await cache
            .handlers()
            .SearchGlobalCacheData?.({ keyword: 'deploy', ...scope } as never, {} as never);

        const items = (reply as unknown as { items: Array<{ id: string; _domain: string; cid: string }> }).items;
        expect(items.map(item => [item._domain, item.id, item.cid])).toEqual([
            ['channel', 'ch', 'c1'],
            ['chat', 'ch:1', 'c1'],
        ]);
    });

    it('forgets every row on clear, as wiping the app data does', () => {
        const cache = new MemoryCache();
        cache.seed('channel', scope, [{ id: 'x' }]);

        cache.clear();

        expect(cache.rows('channel', scope)).toEqual([]);
    });
    it('lists every row of a domain with the scope it is stored under', () => {
        const cache = new MemoryCache();
        cache.seed('channel', scope, [{ id: 'a' }]);
        cache.seed('channel', { cid: 'c2', uid: 'u1' }, [{ id: 'b' }]);
        cache.seed('chat', scope, [{ id: 'x' }]);

        expect(cache.entries('channel')).toEqual([
            { cid: 'c1', uid: 'u1', row: { id: 'a' } },
            { cid: 'c2', uid: 'u1', row: { id: 'b' } },
        ]);
    });
});
