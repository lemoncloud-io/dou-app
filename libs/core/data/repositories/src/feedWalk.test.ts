import { feedCoverageKey, unfinishedFeed } from './feedCoverage';
import { walkFeed } from './feedWalk';
import type { FeedWalkPage } from './feedWalk';

const ROOM = { cid: 'cloud-a', uid: 'me', channelId: 'ch-1' };
const KEY = feedCoverageKey(ROOM.cid, ROOM.uid, ROOM.channelId);

const page = (cursorNo: number | undefined, over: Partial<FeedWalkPage> = {}): FeedWalkPage => ({
    cursorNo,
    fetchedCount: 1,
    latestNo: 0,
    ...over,
});

const answers = (...pages: Array<FeedWalkPage | Error>) => {
    const fetch = jest.fn<Promise<FeedWalkPage>, [number | undefined, number, boolean]>();
    pages.forEach(next =>
        next instanceof Error ? fetch.mockRejectedValueOnce(next) : fetch.mockResolvedValueOnce(next)
    );
    return fetch;
};

describe('walkFeed', () => {
    beforeEach(() => unfinishedFeed.clear());

    it('asks once when the first page reaches the floor', async () => {
        const fetch = answers(page(50, { fetchedCount: 50 }));

        await expect(walkFeed({ cursorNo: 100, floorNo: 50, limit: 50, fetch })).resolves.toEqual({
            fetchedCount: 50,
            reachedNo: 50,
            done: true,
        });
        expect(fetch.mock.calls).toEqual([[100, 50, false]]);
    });

    it('follows the cursor, asking only for what is left above the floor', async () => {
        const fetch = answers(page(80), page(55), page(50));

        await expect(walkFeed({ cursorNo: 100, floorNo: 50, limit: 28, fetch })).resolves.toMatchObject({
            fetchedCount: 3,
            done: true,
        });
        expect(fetch.mock.calls).toEqual([
            [100, 28, false],
            [80, 28, true],
            [55, 5, true],
        ]);
    });

    it('goes on past a page with no row in it', async () => {
        const fetch = answers(page(80, { fetchedCount: 0 }), page(50, { fetchedCount: 0 }));

        await expect(walkFeed({ cursorNo: 100, floorNo: 50, limit: 50, fetch })).resolves.toMatchObject({ done: true });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it.each([0, undefined])('takes a cursor of %s as the start of history', async cursorNo => {
        const fetch = answers(page(80), page(cursorNo));

        await expect(walkFeed({ cursorNo: 100, floorNo: 10, limit: 50, fetch })).resolves.toEqual({
            fetchedCount: 2,
            reachedNo: 0,
            done: true,
        });
    });

    it('works the floor out of the first page', async () => {
        const fetch = answers(page(90, { latestNo: 100 }), page(81));

        await walkFeed({ floorNo: first => first.latestNo - 19, limit: 20, fetch });

        expect(fetch.mock.calls).toEqual([
            [undefined, 20, false],
            [90, 9, true],
        ]);
    });

    it('stops on a cursor that does not move down', async () => {
        const fetch = answers(page(80), page(80));

        await expect(walkFeed({ cursorNo: 100, floorNo: 50, limit: 50, fetch })).resolves.toMatchObject({
            reachedNo: 80,
            done: false,
        });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('stops at the request limit', async () => {
        const fetch = jest.fn(async (cursorNo?: number) => page((cursorNo ?? 0) - 1));

        await expect(walkFeed({ cursorNo: 1_000, floorNo: 1, limit: 50, fetch })).resolves.toMatchObject({
            reachedNo: 950,
            done: false,
        });
        expect(fetch).toHaveBeenCalledTimes(50);
    });

    it('asks before every page after the first whether to go on', async () => {
        const fetch = answers(page(80));

        await expect(
            walkFeed({ cursorNo: 100, floorNo: 50, limit: 50, fetch, shouldContinue: () => false })
        ).resolves.toMatchObject({ reachedNo: 80, done: false });
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    describe('what it leaves open', () => {
        const walk = (fetch: ReturnType<typeof answers>, cursorNo = 100) =>
            walkFeed({ cursorNo, floorNo: 50, limit: 50, fetch, room: ROOM });

        it('records the rest of a range that failed part way, and lets the failure through', async () => {
            await expect(walk(answers(page(80), new Error('socket closed')))).rejects.toThrow('socket closed');

            expect(unfinishedFeed.covered(KEY)).toEqual([[50, 79]]);
        });

        it('clears it as a later walk brings it', async () => {
            unfinishedFeed.add(KEY, 50, 79);

            await expect(walk(answers(page(60), new Error('socket closed')), 80)).rejects.toThrow();
            expect(unfinishedFeed.covered(KEY)).toEqual([[50, 59]]);

            await walk(answers(page(50)), 60);
            expect(unfinishedFeed.covered(KEY)).toEqual([]);
        });

        it('records nothing for a range that never started', async () => {
            await expect(walk(answers(new Error('offline')))).rejects.toThrow('offline');

            expect(unfinishedFeed.covered(KEY)).toEqual([]);
        });

        it('records nothing while the pages are still coming in', async () => {
            const heard: unknown[] = [];
            const stop = unfinishedFeed.subscribe(KEY, ranges => heard.push(ranges));

            await walk(answers(page(80), page(50)));
            stop();

            expect(heard).toEqual([]);
        });
    });
});
