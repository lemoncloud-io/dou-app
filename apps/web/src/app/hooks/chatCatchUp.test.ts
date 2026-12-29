import type { FeedWalkPage } from '@chatic/runtime-react';

import {
    CATCH_UP_LIMIT,
    CATCH_UP_MAX_NUMBERS,
    CATCH_UP_OLDER_LIMIT,
    catchUpChannel,
    createPageGate,
} from './chatCatchUp';

const NEWEST_LIMIT = CATCH_UP_LIMIT;

const feedWithHead = (head: number) => {
    const answer = (top: number, limit: number): FeedWalkPage => {
        const low = top - limit;
        return { cursorNo: low <= 1 ? 0 : low, fetchedCount: limit, latestNo: top - 1 };
    };
    return {
        fetchNewest: jest.fn(async () => answer(head + 1, NEWEST_LIMIT)),
        fetchOlder: jest.fn(async (cursorNo: number, limit: number) => answer(Math.min(cursorNo, head + 1), limit)),
    };
};

const always = () => true;

describe('catchUpChannel', () => {
    it('pulls only the newest page when it already meets what the cache holds', async () => {
        const feed = feedWithHead(110);

        const result = await catchUpChannel({ knownNo: 100, ...feed, shouldContinue: always });

        expect(feed.fetchNewest).toHaveBeenCalledTimes(1);
        expect(feed.fetchOlder).not.toHaveBeenCalled();
        expect(result).toEqual({ olderPages: 0, latestNo: 110, reachedCache: true });
    });

    it('pages older until the pages meet the newest cached row', async () => {
        const feed = feedWithHead(200);

        const result = await catchUpChannel({ knownNo: 100, ...feed, shouldContinue: always });

        expect(feed.fetchOlder.mock.calls).toEqual([
            [171, CATCH_UP_OLDER_LIMIT],
            [171 - CATCH_UP_OLDER_LIMIT, 171 - CATCH_UP_OLDER_LIMIT - 101],
        ]);
        expect(result).toEqual({ olderPages: 2, latestNo: 200, reachedCache: true });
    });

    it('treats a page that starts right above the cached row as meeting it', async () => {
        const feed = feedWithHead(130);

        const result = await catchUpChannel({ knownNo: 100, ...feed, shouldContinue: always });

        expect(feed.fetchOlder).not.toHaveBeenCalled();
        expect(result.reachedCache).toBe(true);
    });

    it('stops at the bound and reports the hole it left', async () => {
        const feed = feedWithHead(10_000);

        const result = await catchUpChannel({ knownNo: 100, ...feed, shouldContinue: always });

        expect(feed.fetchOlder).toHaveBeenCalledTimes(5);
        await expect(feed.fetchOlder.mock.results.at(-1)?.value).resolves.toMatchObject({
            cursorNo: 10_001 - NEWEST_LIMIT - CATCH_UP_MAX_NUMBERS,
        });
        expect(result).toMatchObject({ olderPages: 5, reachedCache: false });
    });

    it('stops at the start of history', async () => {
        const feed = feedWithHead(60);

        const result = await catchUpChannel({ knownNo: 1, ...feed, shouldContinue: always });

        expect(feed.fetchOlder).toHaveBeenCalledTimes(1);
        expect(result).toMatchObject({ olderPages: 1, reachedCache: true });
    });

    it('does not walk a room the cache holds nothing of', async () => {
        const feed = feedWithHead(500);

        const result = await catchUpChannel({ knownNo: 0, ...feed, shouldContinue: always });

        expect(feed.fetchNewest).toHaveBeenCalledTimes(1);
        expect(feed.fetchOlder).not.toHaveBeenCalled();
        expect(result).toMatchObject({ olderPages: 0, reachedCache: false });
    });

    it('reads a newest page with no cursor as the start of history', async () => {
        const fetchNewest = jest.fn(async () => ({ fetchedCount: 0, latestNo: 0 }));
        const fetchOlder = jest.fn();

        const result = await catchUpChannel({ knownNo: 100, fetchNewest, fetchOlder, shouldContinue: always });

        expect(fetchOlder).not.toHaveBeenCalled();
        expect(result).toMatchObject({ olderPages: 0, reachedCache: true });
    });

    it('asks before every older page and stops when told to', async () => {
        const feed = feedWithHead(1_000);
        const shouldContinue = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);

        const result = await catchUpChannel({ knownNo: 100, ...feed, shouldContinue });

        expect(feed.fetchOlder).toHaveBeenCalledTimes(1);
        expect(shouldContinue).toHaveBeenCalledTimes(2);
        expect(result).toMatchObject({ olderPages: 1, reachedCache: false });
    });

    it('stops when an answer does not move the cursor down', async () => {
        const fetchNewest = jest.fn(async () => ({ cursorNo: 500, fetchedCount: 30, latestNo: 529 }));
        const fetchOlder = jest.fn(async (cursorNo: number) => ({ cursorNo, fetchedCount: 0, latestNo: 0 }));

        const result = await catchUpChannel({ knownNo: 100, fetchNewest, fetchOlder, shouldContinue: always });

        expect(fetchOlder).toHaveBeenCalledTimes(1);
        expect(result).toMatchObject({ olderPages: 1, reachedCache: false });
    });

    it('lets a failed page reject, for the caller to drop', async () => {
        const fetchNewest = jest.fn(async () => ({ cursorNo: 300, fetchedCount: 30, latestNo: 329 }));
        const fetchOlder = jest.fn().mockRejectedValue(new Error('socket closed'));

        await expect(catchUpChannel({ knownNo: 100, fetchNewest, fetchOlder, shouldContinue: always })).rejects.toThrow(
            'socket closed'
        );
    });
});

describe('catchUpChannel on pages the server cuts short', () => {
    const cutFeed = (head: number, rowsPerPage: number) => {
        const received = new Set<number>();
        const answer = (top: number, limit: number): FeedWalkPage => {
            const low = Math.max(1, top - Math.min(limit, rowsPerPage));
            for (let no = low; no < top; no += 1) received.add(no);
            return { cursorNo: low <= 1 ? 0 : low, fetchedCount: top - low, latestNo: top - 1 };
        };
        return {
            received,
            fetchNewest: jest.fn(async () => answer(head + 1, NEWEST_LIMIT)),
            fetchOlder: jest.fn(async (cursorNo: number, limit: number) => answer(cursorNo, limit)),
        };
    };
    const missingAbove = (feed: { received: Set<number> }, knownNo: number, head: number) =>
        Array.from({ length: head - knownNo }, (_, i) => knownNo + 1 + i).filter(no => !feed.received.has(no));

    it('covers the same 250 numbers', async () => {
        const feed = cutFeed(350, 10);

        const result = await catchUpChannel({ knownNo: 100, ...feed, shouldContinue: always });

        expect(missingAbove(feed, 100, 350)).toEqual([]);
        expect(result.reachedCache).toBe(true);
    });

    it('leaves no hole too small to be shown as a gap', async () => {
        const feed = cutFeed(385, 30);

        await catchUpChannel({ knownNo: 100, ...feed, shouldContinue: always });

        expect(missingAbove(feed, 100, 385)).toEqual([]);
    });

    it('sends no more requests than five full pages took, up to the last hole it closes', async () => {
        for (let distance = 1; distance <= 400; distance += 1) {
            const head = 100 + NEWEST_LIMIT + distance;
            const feed = cutFeed(head, Infinity);
            await catchUpChannel({ knownNo: 100, ...feed, shouldContinue: always });

            expect(feed.fetchOlder.mock.calls.length).toBeLessThanOrEqual(Math.min(5, Math.ceil(distance / 50)));
            const left = missingAbove(feed, 100, head).length;
            expect(left === 0 || left > 10).toBe(true);
        }
    });
});

describe('createPageGate', () => {
    const flush = () => new Promise(resolve => setTimeout(resolve, 0));

    const openTask = () => {
        let finish: (value: string) => void = () => undefined;
        let fail: (error: Error) => void = () => undefined;
        const promise = new Promise<string>((resolve, reject) => {
            finish = resolve;
            fail = reject;
        });
        return { task: jest.fn(() => promise), finish, fail };
    };

    it('runs at most the given number of tasks at once and starts the next as one ends', async () => {
        const gate = createPageGate(2);
        const [a, b, c] = [openTask(), openTask(), openTask()];

        const results = [gate(a.task), gate(b.task), gate(c.task)];
        expect(a.task).toHaveBeenCalled();
        expect(b.task).toHaveBeenCalled();
        expect(c.task).not.toHaveBeenCalled();

        a.finish('a');
        await results[0];
        await flush();
        expect(c.task).toHaveBeenCalled();

        b.finish('b');
        c.finish('c');
        await expect(Promise.all(results)).resolves.toEqual(['a', 'b', 'c']);
    });

    it('frees the slot of a task that failed and hands the failure to its caller', async () => {
        const gate = createPageGate(1);
        const failing = openTask();
        const next = openTask();

        const first = gate(failing.task);
        const second = gate(next.task);
        failing.fail(new Error('page failed'));

        await expect(first).rejects.toThrow('page failed');
        await flush();
        expect(next.task).toHaveBeenCalled();
        next.finish('ok');
        await expect(second).resolves.toBe('ok');
    });
});
