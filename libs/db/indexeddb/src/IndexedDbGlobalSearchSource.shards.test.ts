import 'fake-indexeddb/auto';
import type { CacheChatView } from '@chatic/bridge-messages';

import { IndexedDBAdapter } from './IndexedDBAdapter';
import { IndexedDBDatabase, TYPE_CID_UID_INDEX } from './IndexedDBDatabase';
import { IndexedDbGlobalSearchSource } from './IndexedDbGlobalSearchSource';
import { indexedIds } from './chatSearchShards';

jest.mock('@chatic/logger', () => ({
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = ((value: unknown) => clone(value)) as typeof structuredClone;
}

const contextFor = (cid: string, uid: string) => ({ getContext: () => ({ cid, uid }), setContext: () => undefined });

const chat = (id: string, chatNo: number, content: string, extra: Partial<CacheChatView> = {}) =>
    ({ id, cid: 'cloud-a', channelId: 'ch-1', chatNo, content, createdAt: chatNo, ...extra }) as CacheChatView;

const ids = (chats: CacheChatView[]) => chats.map(c => c.id).sort();

const chatRowReads = (spy: jest.SpyInstance) =>
    spy.mock.calls.filter(([index, key]) => index === TYPE_CID_UID_INDEX && Array.isArray(key) && key[0] === 'chat')
        .length;

let run = 0;

describe('IndexedDbGlobalSearchSource — search shards', () => {
    let db: IndexedDBDatabase;
    let chats: IndexedDBAdapter<'chat'>;
    let source: IndexedDbGlobalSearchSource;
    let loadAll: jest.SpyInstance;
    let me: string;

    beforeEach(async () => {
        run += 1;
        me = `me-${run}`;
        db = new IndexedDBDatabase();
        chats = new IndexedDBAdapter(db, 'chat', contextFor('cloud-a', me));
        source = new IndexedDbGlobalSearchSource(db);
        loadAll = jest.spyOn(db, 'loadAll');
    });

    afterEach(() => loadAll.mockRestore());

    it('answers from the shards without reading every chat row', async () => {
        await chats.saveAll([chat('a', 1, 'Lemon tea'), chat('b', 2, 'coffee'), chat('c', 80, 'LEMONADE')]);

        const result = await source.search('lemon', { uid: me, cid: 'cloud-a' });

        expect(ids(result.chats)).toEqual(['a', 'c']);
        expect(chatRowReads(loadAll)).toBe(0);
    });

    it('fills the shards once for rows cached before they existed, then answers from them', async () => {
        await db.saveAll(
            [chat('a', 1, 'lemon'), chat('b', 2, 'lime')].map(item => ({
                key: `chat:cloud-a:${me}:${item.id}`,
                type: 'chat' as const,
                cid: 'cloud-a',
                uid: me,
                id: item.id,
                channel_id: 'ch-1',
                chat_no: item.chatNo,
                data: item,
            }))
        );

        expect(ids((await source.search('lemon', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['a']);
        expect(chatRowReads(loadAll)).toBe(1);
        await new Promise(resolve => setTimeout(resolve, 0));

        expect(ids((await source.search('li', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['b']);
        expect(chatRowReads(loadAll)).toBe(1);
    });

    it('follows an edit and drops a deleted or cleared message', async () => {
        await chats.saveAll([chat('a', 1, 'lemon'), chat('b', 2, 'lemon pie'), chat('c', 3, 'other')]);
        await chats.save('a', chat('a', 1, 'grapefruit'));
        await chats.delete('b');

        expect(ids((await source.search('lemon', { uid: me, cid: 'cloud-a' })).chats)).toEqual([]);
        expect(ids((await source.search('grape', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['a']);

        await chats.clearByChannelId('ch-1');
        expect((await source.search('o', { uid: me, cid: 'cloud-a' })).chats).toEqual([]);
        expect(chatRowReads(loadAll)).toBe(0);
    });

    it('moves an entry with its row, so a row that changed block and was deleted leaves nothing behind', async () => {
        await chats.save('a', chat('a', 10, 'lemon'));
        await chats.save('a', chat('a', 100, 'lemon'));
        await chats.delete('a');

        expect(await db.loadAll(TYPE_CID_UID_INDEX, ['chatsearch', 'cloud-a', me])).toEqual([]);
    });

    it('leaves the shard alone when a write changes nothing it indexes', async () => {
        await chats.saveAll([chat('a', 1, 'lemon'), chat('b', 2, 'lime')]);
        const put = jest.spyOn(IDBObjectStore.prototype, 'put');
        const get = jest.spyOn(IDBObjectStore.prototype, 'get');

        await chats.saveAll([chat('a', 1, 'lemon', { readCount: 4 } as Partial<CacheChatView>)]);
        const shardKeys = (spy: jest.SpyInstance) =>
            spy.mock.calls
                .map(([arg]) => (typeof arg === 'string' ? arg : (arg as { key?: unknown })?.key))
                .filter(key => typeof key === 'string' && key.startsWith('chatsearch:'));

        expect(shardKeys(put)).toEqual([]);
        expect(shardKeys(get)).toEqual([]);
        await chats.saveAll([chat('a', 1, 'lemon curd')]);
        expect(shardKeys(put)).toHaveLength(1);
        put.mockRestore();
        get.mockRestore();
        expect(ids((await source.search('curd', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['a']);
    });

    it('indexes a row cached before the shards existed once anything fills its scope', async () => {
        await db.save({
            key: `chat:cloud-a:${me}:a`,
            type: 'chat',
            cid: 'cloud-a',
            uid: me,
            id: 'a',
            channel_id: 'ch-1',
            chat_no: 1,
            data: chat('a', 1, 'lemon'),
        });
        await chats.saveAll([chat('a', 1, 'lemon'), chat('b', 2, 'lime')]);

        expect(ids((await source.search('lemon', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['a']);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(ids((await source.search('lemon', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['a']);
        expect(chatRowReads(loadAll)).toBe(1);
    });

    it('drops the shards with the scope on a full clear', async () => {
        await chats.saveAll([chat('a', 1, 'lemon')]);
        await chats.clearAll();

        expect((await source.search('lemon', { uid: me, cid: 'cloud-a' })).chats).toEqual([]);
        expect(await db.loadAll(TYPE_CID_UID_INDEX, ['chatsearch', 'cloud-a', me])).toEqual([]);
    });

    it('drops the shards of blocks the channel cap evicted', async () => {
        const capped = new IndexedDBAdapter(db, 'chat', contextFor('cloud-a', me), { maxChatsPerChannel: 10 });
        await capped.saveAll(Array.from({ length: 120 }, (_, i) => chat(`m${i + 1}`, i + 1, `word ${i + 1}`)));

        const result = await source.search('word', { uid: me, cid: 'cloud-a' });
        expect(ids(result.chats)).toEqual(Array.from({ length: 10 }, (_, i) => `m${111 + i}`).sort());
        const shards = await db.loadAll(TYPE_CID_UID_INDEX, ['chatsearch', 'cloud-a', me]);
        expect(shards).toHaveLength(1);
    });

    it('returns the newest matches first and stops at chatLimit', async () => {
        await chats.saveAll(Array.from({ length: 30 }, (_, i) => chat(`m${i + 1}`, i + 1, 'match')));

        const result = await source.search('match', { uid: me, cid: 'cloud-a', chatLimit: 5 });

        expect(result.chats.map(c => c.id)).toEqual(['m30', 'm29', 'm28', 'm27', 'm26']);
    });

    it('counts only messages the screens show toward chatLimit', async () => {
        await chats.saveAll([
            chat('m1', 1, 'thumbs'),
            chat('m2', 2, 'thumbs'),
            ...Array.from({ length: 6 }, (_, i) =>
                chat(`r${i}`, 10 + i, 'thumbs', { subType: 'reaction' } as Partial<CacheChatView>)
            ),
            chat('h1', 20, 'thumbs', { hidden: true } as Partial<CacheChatView>),
        ]);

        const result = await source.search('thumbs', { uid: me, cid: 'cloud-a', chatLimit: 2 });

        expect(result.chats.filter(c => !c.hidden && !(c as { subType?: string }).subType).map(c => c.id)).toEqual([
            'm2',
            'm1',
        ]);
    });

    it('drops an entry whose row is gone the first time a search meets it', async () => {
        await chats.saveAll([chat('a', 1, 'lemon'), chat('b', 2, 'lemon')]);
        await db.delete(`chat:cloud-a:${me}:a`);

        expect(ids((await source.search('lemon', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['b']);
        await new Promise(resolve => setTimeout(resolve, 0));

        const shards = await db.loadAll(TYPE_CID_UID_INDEX, ['chatsearch', 'cloud-a', me]);
        expect(indexedIds(shards as never)).toBe(1);
    });

    it('fills from the row as it is when the fill runs, so a row gone since the scan is not indexed', async () => {
        await db.writeBatch({ fillSearchRows: [`chat:cloud-a:${me}:gone`] });
        expect(await db.loadAll(TYPE_CID_UID_INDEX, ['chatsearch', 'cloud-a', me])).toEqual([]);
    });

    it('keeps each cloud and user to its own shards, and searches every cloud when no cid is given', async () => {
        const otherCloud = new IndexedDBAdapter(db, 'chat', contextFor('cloud-b', me));
        const otherUser = new IndexedDBAdapter(db, 'chat', contextFor('cloud-a', `them-${run}`));
        await chats.saveAll([chat('a', 1, 'lemon')]);
        await otherCloud.saveAll([chat('b', 1, 'lemon', { cid: 'cloud-b' })]);
        await otherUser.saveAll([chat('c', 1, 'lemon')]);

        expect(ids((await source.search('lemon', { uid: me, cid: 'cloud-a' })).chats)).toEqual(['a']);
        expect(ids((await source.search('lemon', { uid: me })).chats)).toEqual(['a', 'b']);
        expect(chatRowReads(loadAll)).toBe(0);
    });
});
