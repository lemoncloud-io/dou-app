import 'fake-indexeddb/auto';
import type { IndexedDbChatSearchEntry, IndexedDbChatSearchShard } from '@chatic/data-local';

import {
    CHAT_SEARCH_BLOCK_SIZE,
    chatSearchBlockOf,
    chatSearchMerges,
    chatSearchShardKey,
    entryDrop,
    evictedSearchShardRange,
    evictionTrim,
    indexedIds,
    matchShards,
    mergeShardEntries,
    packEntries,
    shardsCanAnswer,
    unpackEntries,
} from './chatSearchShards';

type Entries = Record<string, IndexedDbChatSearchEntry>;

const packed = (entries: Entries): string => packEntries(new Map(Object.entries(entries)));

const entriesOf = (change: ReturnType<typeof mergeShardEntries>) =>
    change && 'put' in change ? Object.fromEntries(unpackEntries(change.put.packed)) : change;

const scope = { cid: 'cloud-a', uid: 'me' };

const row = (id: string, chatNo: number | undefined, content: unknown, createdAt = 1, channelId = 'ch-1') => ({
    id,
    channel_id: channelId,
    chat_no: chatNo,
    data: { id, channelId, chatNo, content, createdAt },
});

describe('chatSearchShards', () => {
    it('puts fifty chat numbers in one block and unsent rows in a block of their own', () => {
        expect(chatSearchBlockOf(1)).toBe(chatSearchBlockOf(CHAT_SEARCH_BLOCK_SIZE - 1));
        expect(chatSearchBlockOf(CHAT_SEARCH_BLOCK_SIZE - 1)).not.toBe(chatSearchBlockOf(CHAT_SEARCH_BLOCK_SIZE));
        expect(chatSearchBlockOf(0)).toBe(chatSearchBlockOf(undefined));
        expect(chatSearchBlockOf(0)).not.toBe(chatSearchBlockOf(1));
    });

    it('orders a room shard keys by block so a key range can drop the oldest blocks', () => {
        const keys = [9, 120, 1_000_000, 51].map(no => chatSearchShardKey('c', 'u', 'ch', no));
        expect([...keys].sort()).toEqual([9, 51, 120, 1_000_000].map(no => chatSearchShardKey('c', 'u', 'ch', no)));
    });

    it('drops only blocks whose every chat number is at or below the eviction boundary', () => {
        const range = evictedSearchShardRange('c', 'u', 'ch', 149);
        expect(range?.includes(chatSearchShardKey('c', 'u', 'ch', 1))).toBe(true);
        expect(range?.includes(chatSearchShardKey('c', 'u', 'ch', 149))).toBe(true);
        expect(range?.includes(chatSearchShardKey('c', 'u', 'ch', 150))).toBe(false);
        expect(range?.includes(chatSearchShardKey('c', 'u', 'ch', 0))).toBe(false);

        const partial = evictedSearchShardRange('c', 'u', 'ch', 148);
        expect(partial?.includes(chatSearchShardKey('c', 'u', 'ch', 100))).toBe(false);
        expect(partial?.includes(chatSearchShardKey('c', 'u', 'ch', 99))).toBe(true);
        expect(evictedSearchShardRange('c', 'u', 'ch', 10)).toBeNull();
    });

    it('groups rows by shard and indexes every row, even one with no text', () => {
        const merges = chatSearchMerges(scope, [
            row('a', 1, 'Hello World', 5),
            row('b', 2, undefined),
            row('c', 60, 'later'),
        ]);
        expect(merges).toHaveLength(2);
        expect(merges[0].entries).toEqual({ a: ['hello world', 5, 1], b: ['', 1, 2] });
        expect(merges[1].entries).toEqual({ c: ['later', 1, 60] });
    });

    it('replaces an entry on a write and leaves it alone on a fill', () => {
        const existing: IndexedDbChatSearchShard = {
            ...chatSearchMerges(scope, [row('a', 1, 'old')])[0].shard,
            packed: packed({ a: ['old', 1, 1] }),
        };
        const write = chatSearchMerges(scope, [row('a', 1, 'new'), row('b', 2, 'two')])[0];
        const fill = chatSearchMerges(scope, [row('a', 1, 'stale'), row('b', 2, 'two')], { onlyAbsent: true })[0];
        expect(entriesOf(mergeShardEntries(existing, write))).toEqual({ a: ['new', 1, 1], b: ['two', 1, 2] });
        expect(entriesOf(mergeShardEntries(existing, fill))).toEqual({ a: ['old', 1, 1], b: ['two', 1, 2] });
        expect(
            mergeShardEntries({ ...existing, packed: packed({ a: ['new', 1, 1], b: ['two', 1, 2] }) }, write)
        ).toBeNull();
    });

    it('drops a deleted row from its shard and deletes a shard left empty', () => {
        const shard = chatSearchMerges(scope, [row('a', 1, 'x')])[0].shard;
        const existing: IndexedDbChatSearchShard = { ...shard, packed: packed({ a: ['x', 1, 1], b: ['y', 1, 2] }) };
        const drop = entryDrop({ ...row('a', 1, 'x'), ...scope });

        expect(drop.shard.key).toBe(shard.key);
        expect(entriesOf(mergeShardEntries(existing, drop))).toEqual({ b: ['y', 1, 2] });
        expect(mergeShardEntries({ ...existing, packed: packed({ a: ['x', 1, 1] }) }, drop)).toEqual({
            delete: shard.key,
        });
        expect(mergeShardEntries(undefined, drop)).toBeNull();
    });

    it('trims the boundary block of an eviction down to the rows above the boundary', () => {
        expect(evictionTrim(scope, 'ch-1', 149)).toBeNull();
        const trim = evictionTrim(scope, 'ch-1', 120)!;
        expect(trim.shard.key).toBe(chatSearchShardKey('cloud-a', 'me', 'ch-1', 120));
        const existing: IndexedDbChatSearchShard = {
            ...trim.shard,
            packed: packed({ a: ['x', 1, 110], b: ['y', 1, 120], c: ['z', 1, 121] }),
        };
        expect(entriesOf(mergeShardEntries(existing, trim))).toEqual({ c: ['z', 1, 121] });
    });

    it('matches each id once, newest first, and counts the ids it indexes', () => {
        const shard = (key: string, entries: Entries): IndexedDbChatSearchShard => ({
            key,
            type: 'chatsearch',
            cid: 'c',
            uid: 'u',
            channel_id: 'ch',
            packed: packed(entries),
        });
        const shards = [
            shard('1', { a: ['lemon tea', 10, 1], b: ['coffee', 30, 2] }),
            shard('2', { c: ['lemonade', 20, 51], a: ['lemon tea', 10, 1] }),
        ];
        expect(matchShards(shards, 'lemon').map(({ id, createdAt, shard }) => [id, createdAt, shard.key])).toEqual([
            ['c', 20, '2'],
            ['a', 10, '1'],
        ]);
        expect(indexedIds(shards)).toBe(4);
        expect(indexedIds([shard('3', {})])).toBe(0);
    });

    it('packs entries into one string and reads them back, keeping separators out of the text', () => {
        const merge = chatSearchMerges(scope, [row('a', 1, 'One\u0001Two\u0002', 7)])[0];
        expect(merge.entries.a).toEqual(['one two ', 7, 1]);
        const entries: Entries = { a: ['first line', 7, 1], 'x:12': ['', 0, 0] };

        expect(Object.fromEntries(unpackEntries(packed(entries)))).toEqual(entries);
        expect(unpackEntries('').size).toBe(0);
        expect(shardsCanAnswer('lemon')).toBe(true);
        expect(shardsCanAnswer('a\u0001b')).toBe(false);
    });
});
