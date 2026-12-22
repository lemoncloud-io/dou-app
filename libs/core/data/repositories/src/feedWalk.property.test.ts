import * as fc from 'fast-check';

import { ChatLocalDataSource } from '@chatic/data-local';
import { createPartitionedMemoryStorage } from '@chatic/data-local/testing';

import { ChatRepository } from './ChatRepository';
import { feedCoverage, uncoveredIn } from './feedCoverage';
import { walkFeed } from './feedWalk';
import type { FeedRange } from './feedCoverage';
import type { DataContextProvider } from './types';
import type { IChatSocketDataSource, IUploadSocketDataSource } from '@chatic/data-api';

const RUNS = { numRuns: 150, seed: 1218 };
const CONTEXT = { cid: 'cloud-a', sid: 'site-1', uid: 'me' };

interface Room {
    head: number;
    deleted: number[];
    sizes: number[];
    cached: number[];
    cursorNo: number;
    span: number;
}

const room = fc.integer({ min: 1, max: 80 }).chain(head => {
    const some = fc.uniqueArray(fc.integer({ min: 1, max: head }), { maxLength: 40 });
    return fc.record<Room>({
        head: fc.constant(head),
        deleted: some,
        sizes: fc.array(fc.integer({ min: 1, max: 60 }), { minLength: head, maxLength: head }),
        cached: some,
        cursorNo: fc.integer({ min: 2, max: head + 20 }),
        span: fc.integer({ min: 1, max: 50 }),
    });
});

const answerOf =
    ({ head, deleted, sizes }: Room, budget: number) =>
    async ({ cursorNo, limit = 20, channelId }: { cursorNo?: number; limit?: number; channelId: string }) => {
        const top = Math.min(cursorNo ?? head + 1, head + 1);
        const counted = Array.from({ length: Math.min(limit, top - 1) }, (_, index) => top - 1 - index);
        const alive = counted.filter(no => !deleted.includes(no));
        const carried: number[] = [];
        let used = 0;
        for (const no of alive) {
            used += sizes[no - 1];
            if (carried.length > 0 && used > budget) break;
            carried.push(no);
        }
        const list = carried.map(chatNo => ({
            id: `${channelId}:${chatNo}`,
            cid: CONTEXT.cid,
            channelId,
            chatNo,
            isPending: false,
            isFailed: false,
            createdAtMs: chatNo,
            updatedAtMs: chatNo,
        }));
        const lowest = counted[counted.length - 1] ?? 1;
        if (carried.length === alive.length) return { list, limit, cursorNo: lowest > 1 ? lowest : 0 };
        const oldest = carried[carried.length - 1];
        return { list, limit: carried[0] - oldest + 1, cursorNo: oldest };
    };

const receive = async (input: Room, budget: number) => {
    feedCoverage.clear();
    const contextProvider: DataContextProvider = { getContext: () => CONTEXT, setContext: () => undefined };
    const local = new ChatLocalDataSource(contextProvider, createPartitionedMemoryStorage('chat'));
    const fetchChat = jest.fn(answerOf(input, budget));
    const repository = new ChatRepository(
        { fetchChat } as Partial<IChatSocketDataSource> as IChatSocketDataSource,
        local,
        contextProvider,
        {} as Partial<IUploadSocketDataSource> as IUploadSocketDataSource
    );
    const channelId = 'ch-1';
    await local.cacheWriteMany(input.cached.map(chatNo => ({ id: `${channelId}:${chatNo}`, channelId, chatNo })));

    const floorNo = Math.max(1, input.cursorNo - input.span);
    const cursorIsRow = input.cursorNo <= input.head;
    const result = await walkFeed({
        cursorNo: input.cursorNo,
        floorNo,
        limit: input.span,
        fetch: (cursorNo, limit, isFollowUp) =>
            repository.refreshList(
                { channelId, cursorNo, limit },
                { markMissingHidden: true, cursorIsRow: isFollowUp || cursorIsRow }
            ),
        maxRequests: 200,
    });

    let covered: readonly FeedRange[] = [];
    repository.observeFeedCoverage(channelId, ranges => (covered = ranges))();
    const rows = await Promise.all(
        Array.from({ length: input.head }, (_, index) => local.cacheRead(`${channelId}:${index + 1}`))
    );
    return {
        done: result.done,
        requests: fetchChat.mock.calls.length,
        shown: rows.flatMap(row => (row && !row.hidden && row.chatNo >= floorNo ? [row.chatNo] : [])),
        open: uncoveredIn(covered, floorNo, Math.min(input.cursorNo - 1, input.head)),
    };
};

describe('walkFeed over a room the server answers in pieces', () => {
    it('leaves the cache and the answered numbers as one whole answer does', async () => {
        await fc.assert(
            fc.asyncProperty(room, fc.integer({ min: 1, max: 300 }), async (input, budget) => {
                const whole = await receive(input, Infinity);
                const cut = await receive(input, budget);

                expect(whole.requests).toBe(1);
                expect(cut.done).toBe(true);
                expect(cut.shown).toEqual(whole.shown);
                if (input.cursorNo <= input.head) expect(cut.open).toEqual([]);
            }),
            RUNS
        );
    });
});
