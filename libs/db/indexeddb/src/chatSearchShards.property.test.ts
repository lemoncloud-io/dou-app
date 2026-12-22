import 'fake-indexeddb/auto';
import * as fc from 'fast-check';
import type { CacheChatView } from '@chatic/bridge-messages';

import { IndexedDBAdapter } from './IndexedDBAdapter';
import { IndexedDBDatabase, TYPE_CID_UID_INDEX } from './IndexedDBDatabase';
import { indexedIds } from './chatSearchShards';
import { IndexedDbGlobalSearchSource } from './IndexedDbGlobalSearchSource';

jest.mock('@chatic/logger', () => ({
    logger: { debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = ((value: unknown) => clone(value)) as typeof structuredClone;
}

const RUNS = { numRuns: 60, seed: 2212 };
const WORDS = ['lemon', 'lime', 'tea', 'Lemonade', '회의', '자료'];
const KEYWORDS = ['lemon', 'li', 'tea', '회의', 'e', 'zz'];
const CHANNELS = ['ch-1', 'ch-2'];

type Op =
    | { kind: 'write'; id: number; chatNo: number; channel: number; words: number[]; hidden: boolean }
    | { kind: 'writeBehind'; id: number; chatNo: number; channel: number; words: number[] }
    | { kind: 'delete'; id: number }
    | { kind: 'clearChannel'; channel: number }
    | { kind: 'clearAll' };

const words = fc.array(fc.integer({ min: 0, max: WORDS.length - 1 }), { maxLength: 3 });
const op: fc.Arbitrary<Op> = fc.oneof(
    {
        weight: 8,
        arbitrary: fc.record({
            kind: fc.constant('write' as const),
            id: fc.integer({ min: 1, max: 4 }),
            chatNo: fc.integer({ min: 0, max: 260 }),
            channel: fc.integer({ min: 0, max: 1 }),
            words,
            hidden: fc.boolean(),
        }),
    },
    {
        weight: 2,
        arbitrary: fc.record({
            kind: fc.constant('writeBehind' as const),
            id: fc.integer({ min: 1, max: 40 }),
            chatNo: fc.integer({ min: 1, max: 260 }),
            channel: fc.integer({ min: 0, max: 1 }),
            words,
        }),
    },
    { weight: 2, arbitrary: fc.record({ kind: fc.constant('delete' as const), id: fc.integer({ min: 1, max: 4 }) }) },
    {
        weight: 1,
        arbitrary: fc.record({ kind: fc.constant('clearChannel' as const), channel: fc.integer({ min: 0, max: 1 }) }),
    },
    { weight: 1, arbitrary: fc.constant({ kind: 'clearAll' as const }) }
);

const chatOf = (id: number, chatNo: number, channel: number, picked: number[], hidden = false): CacheChatView =>
    ({
        id: `m${id}`,
        cid: 'cloud-a',
        channelId: CHANNELS[channel],
        chatNo,
        content: picked.map(index => WORDS[index]).join(' '),
        createdAt: id * 10 + chatNo,
        ...(hidden ? { hidden: true } : {}),
    }) as CacheChatView;

let run = 0;

const store = (prefix: string) => {
    run += 1;
    const uid = `${prefix}-${run}`;
    const db = new IndexedDBDatabase();
    const adapter = new IndexedDBAdapter(
        db,
        'chat',
        { getContext: () => ({ cid: 'cloud-a', uid }), setContext: () => undefined },
        { maxChatsPerChannel: 12 }
    );
    return { uid, db, adapter };
};

const apply = async ({ uid, db, adapter }: ReturnType<typeof store>, step: Op, index: number, deleteTwo = false) => {
    if (step.kind === 'write') {
        await adapter.save(`m${step.id}`, chatOf(step.id, step.chatNo, step.channel, step.words, step.hidden));
    } else if (step.kind === 'writeBehind') {
        const item = chatOf(1000 + index, step.chatNo, step.channel, step.words);
        await db.save({
            key: `chat:cloud-a:${uid}:${item.id}`,
            type: 'chat',
            cid: 'cloud-a',
            uid,
            id: item.id,
            channel_id: item.channelId,
            chat_no: item.chatNo,
            data: item,
        });
    } else if (step.kind === 'delete') {
        await (deleteTwo ? adapter.deleteAll([`m${step.id}`, `m${step.id + 1}`]) : adapter.delete(`m${step.id}`));
    } else if (step.kind === 'clearChannel') {
        await adapter.clearByChannelId(CHANNELS[step.channel]);
    } else {
        await adapter.clearAll();
    }
};

describe('search shards — properties', () => {
    it('finds exactly what a scan of every cached row finds, after any writes, edits, deletes, clears and evictions', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(op, { minLength: 4, maxLength: 25, size: 'max' }),
                fc.boolean(),
                async (ops, searchMidway) => {
                    const target = store('p');
                    const source = new IndexedDbGlobalSearchSource(target.db);
                    const query = { uid: target.uid, cid: 'cloud-a' };

                    for (const [index, step] of ops.entries()) {
                        await apply(target, step, index);
                        if (searchMidway && index === Math.floor(ops.length / 2)) {
                            await source.search('lemon', query);
                            await new Promise(resolve => setTimeout(resolve, 0));
                        }
                    }

                    const rows = (await target.adapter.loadAll()) as CacheChatView[];
                    for (const keyword of KEYWORDS) {
                        const expected = rows
                            .filter(
                                row => typeof row.content === 'string' && row.content.toLowerCase().includes(keyword)
                            )
                            .map(row => row.id)
                            .sort();
                        const found = (await source.search(keyword, query)).chats.map(row => row.id).sort();
                        expect(found).toEqual(expected);
                    }
                }
            ),
            RUNS
        );
    }, 120_000);

    it('keeps one shard entry per cached row when every write goes through the adapter', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.array(
                    op.filter(step => step.kind !== 'writeBehind'),
                    { minLength: 4, maxLength: 30, size: 'max' }
                ),
                async ops => {
                    const target = store('q');
                    for (const [index, step] of ops.entries()) await apply(target, step, index, true);
                    const rows = await target.adapter.loadAll();
                    const shards = await target.db.loadAll(TYPE_CID_UID_INDEX, ['chatsearch', 'cloud-a', target.uid]);
                    expect(indexedIds(shards as never)).toBe(rows.length);
                }
            ),
            RUNS
        );
    }, 120_000);
});
