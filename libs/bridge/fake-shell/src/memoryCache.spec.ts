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
