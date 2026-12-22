import { feedCoverageKey, unfinishedFeed } from '@chatic/data-repositories';

import { coreEngine } from '../../engine/engine';
import { initAppRuntime, resetRuntimeEngine } from '../init';
import { fetchRoomFeed, prefetchRoomFeed } from './syncCommands';

const PAGE = 20;
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

interface RoomOptions {
    cached: number;
    head: number;
    rowsPerPage?: number;
    deleted?: number[];
    isOldShell?: boolean;
}

const openRoom = ({ cached, head, rowsPerPage = Infinity, deleted = [], isOldShell = false }: RoomOptions) => {
    const held = new Set(range(1, cached));
    const requests: Array<[number | undefined, number]> = [];
    const failing = new Set<number>();
    const room = { uid: 'me', isVerified: true, head, covered: [] as Array<[number, number]> };
    const coverageListeners = jest.fn();

    const answer = async ({ cursorNo, limit = PAGE }: { cursorNo?: number; limit?: number }) => {
        requests.push([cursorNo, limit]);
        if (failing.has(requests.length)) throw new Error('socket closed');
        const top = (cursorNo ?? room.head + 1) - 1;
        const lowest = Math.max(1, top - limit + 1);
        const alive = range(lowest, top)
            .reverse()
            .filter(no => !deleted.includes(no));
        const carried = alive.slice(0, rowsPerPage);
        const isCut = carried.length < alive.length;
        const oldest = isCut ? carried[carried.length - 1] : lowest;
        await Promise.resolve();
        carried.forEach(no => held.add(no));
        return {
            fetchedCount: carried.length,
            latestNo: carried[0] ?? 0,
            cursorNo: oldest <= 1 ? 0 : oldest,
            total: room.head,
            ...(isOldShell ? {} : { limit: isCut ? carried[0] - oldest + 1 : limit }),
        };
    };
    const chat = {
        cacheReadList: jest.fn(async () => ({ list: [...held].map(chatNo => ({ chatNo })) })),
        refreshList: jest.fn(answer),
        observeFeedCoverage: (_channelId: string, callback: (covered: Array<[number, number]>) => void) => {
            coverageListeners();
            callback(room.covered);
            return () => undefined;
        },
    };
    let inFlight: Promise<unknown> | undefined;
    const enter = jest.fn((_cid: string, _channelId: string, options?: { fresh?: boolean }) => {
        if (!inFlight || options?.fresh) inFlight = answer({});
        return inFlight;
    });
    initAppRuntime({
        ...coreEngine,
        session: { ...coreEngine.session, snapshot: () => ({ uidByCloud: { c1: room.uid } }) },
        connection: { ...coreEngine.connection, snapshot: () => ({ verifiedSlots: room.isVerified ? ['c1'] : [] }) },
        data: { ...coreEngine.data, cloudRepositories: () => ({ chat }) },
        sync: { ...coreEngine.sync, fetchRoomFeed: enter, prefetchRoomFeed: enter },
    } as never);
    const missing = () => range(cached + 1, room.head).filter(no => !held.has(no) && !deleted.includes(no));
    return { requests, failing, room, missing, chat, enter, held };
};

const unfinished = () => unfinishedFeed.covered(feedCoverageKey('c1', 'me', 'ch-1'));

afterEach(() => {
    resetRuntimeEngine();
    unfinishedFeed.clear();
});

describe('a newest page that lands before the catch-up and does not reach the cache', () => {
    const ways: Array<[string, (knownNo: number) => Promise<unknown>]> = [
        ['entering the room', knownNo => fetchRoomFeed('c1', 'ch-1', { cache: 'hit', fresh: false, knownNo })],
        ['returning to the foreground', knownNo => fetchRoomFeed('c1', 'ch-1', { cache: 'hit', fresh: true, knownNo })],
        ['the head moving on', knownNo => fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo })],
        ['tapping the room on home', () => prefetchRoomFeed('c1', 'ch-1')],
    ];

    it.each(ways)('leaves no hidden hole when the server cuts it short: %s', async (_name, fetchNewest) => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });

        await fetchNewest(100);
        await settle();

        expect(room.missing()).toEqual([]);
    });

    it.each(ways)('closes 10 numbers or fewer left under a whole page: %s', async (_name, fetchNewest) => {
        const room = openRoom({ cached: 100, head: 130 });

        await fetchNewest(100);
        await settle();

        expect(room.missing()).toEqual([]);
        expect(room.requests).toEqual([
            [undefined, 20],
            [111, 10],
        ]);
    });

    it.each<[string, RoomOptions]>([
        ['reaches the cache', { cached: 100, head: 115 }],
        ['reaches it under deleted newest numbers', { cached: 60, head: 115, deleted: [113, 114, 115] }],
        ['stops more than 10 numbers above it, which shows as a gap', { cached: 100, head: 131 }],
        ['meets an empty cache', { cached: 0, head: 500 }],
    ])('sends one request when a whole page %s', async (_name, options) => {
        const room = openRoom(options);

        await prefetchRoomFeed('c1', 'ch-1');
        await settle();

        expect(room.requests).toHaveLength(1);
    });

    it('leaves a cold room to page on its own, cut or not', async () => {
        const room = openRoom({ cached: 0, head: 115, rowsPerPage: 8 });

        await prefetchRoomFeed('c1', 'ch-1');
        await settle();

        expect(room.requests).toHaveLength(1);
    });

    it('sends the first request without waiting for the cache, and answers with the first page', async () => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });
        let answerCache!: (cached: { list: { chatNo: number }[] }) => void;
        room.chat.cacheReadList.mockReturnValue(new Promise(resolve => (answerCache = resolve)));

        const tap = prefetchRoomFeed('c1', 'ch-slow');
        expect(room.enter).toHaveBeenCalledTimes(1);
        expect(room.chat.cacheReadList.mock.invocationCallOrder[0]).toBeLessThan(
            room.enter.mock.invocationCallOrder[0]
        );
        await expect(tap).resolves.toMatchObject({ fetchedCount: 8 });
        answerCache({ list: [] });
        await settle();
    });

    it('is followed once for a tap and the entry that joins its fetch', async () => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });

        await Promise.all([
            prefetchRoomFeed('c1', 'ch-1'),
            fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 }),
        ]);
        await settle();

        expect(room.requests).toEqual([
            [undefined, 20],
            [108, 7],
        ]);
    });

    it('follows a newer page down to where the one before it began', async () => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });

        const entry = fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 });
        room.room.head = 135;
        const head = fetchRoomFeed('c1', 'ch-1', { cache: 'hit', fresh: true, knownNo: 115 });
        await Promise.all([entry, head]);
        await settle();

        expect(room.missing()).toEqual([]);
    });

    it('leaves alone numbers another page has answered for', async () => {
        const room = openRoom({ cached: 100, head: 130 });
        room.room.covered = [[95, 130]];

        await prefetchRoomFeed('c1', 'ch-1');
        await settle();

        expect(room.requests).toHaveLength(1);
    });

    it('records on this side what a failure left open, without failing the caller', async () => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });
        room.failing.add(2);

        await expect(fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 })).resolves.toMatchObject({
            fetchedCount: 8,
        });
        await settle();

        expect(unfinished()).toEqual([[101, 107]]);
    });

    it('closes a small hole behind an app shell that does not say how much its page counted', async () => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8, isOldShell: true });

        await fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 });
        await settle();

        expect(room.missing()).toEqual([]);
    });

    it.each(['account', 'socket'])('stops once the %s is gone', async what => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });

        const entry = fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 });
        if (what === 'account') room.room.uid = 'someone-else';
        else room.room.isVerified = false;
        await entry;
        await settle();

        expect(room.requests).toHaveLength(1);
        expect(unfinished()).toEqual([[101, 107]]);
    });

    it('goes on with the next page when a cache read never answers', async () => {
        jest.useFakeTimers();
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });
        room.chat.cacheReadList.mockReturnValueOnce(new Promise(() => undefined));

        await prefetchRoomFeed('c1', 'ch-1');
        await fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 });
        await jest.advanceTimersByTimeAsync(5_000);
        jest.useRealTimers();

        expect(room.missing()).toEqual([]);
    });

    it.each<[string, boolean]>([
        ['before', false],
        ['after', true],
    ])('closes a small hole left between two pages when the older one lands %s the newer', async (_name, isLate) => {
        const room = openRoom({ cached: 100, head: 115 });
        let land!: (value: unknown) => void;
        const held = new Promise(resolve => (land = resolve));
        const stale = await room.enter('c1', 'ch-1');
        if (isLate) room.enter.mockReturnValueOnce(held.then(() => stale));

        const entry = fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 });
        room.room.head = 144;
        const back = fetchRoomFeed('c1', 'ch-1', { cache: 'hit', fresh: true, knownNo: 100 });
        await back;
        await settle();
        land(undefined);
        await entry;
        await settle();

        expect(room.missing()).toEqual([]);
        expect(room.requests).toEqual([
            [undefined, 20],
            [undefined, 20],
            [125, 9],
        ]);
    });

    it('follows a page while an earlier request of the room never settles', async () => {
        const room = openRoom({ cached: 100, head: 115, rowsPerPage: 8 });
        room.enter.mockReturnValueOnce(new Promise(() => undefined));

        void fetchRoomFeed('c1', 'ch-1', { cache: 'hit', knownNo: 100 });
        await fetchRoomFeed('c1', 'ch-1', { cache: 'hit', fresh: true, knownNo: 100 });
        await settle();

        expect(room.missing()).toEqual([]);
    });

    it('still completes the page it asked for when the cache cannot be read', async () => {
        const room = openRoom({ cached: 80, head: 115, rowsPerPage: 8 });
        room.chat.cacheReadList.mockRejectedValueOnce(new Error('cache closed'));

        await prefetchRoomFeed('c1', 'ch-1');
        await settle();

        expect(room.requests).toEqual([
            [undefined, 20],
            [108, 12],
            [100, 4],
        ]);
    });
});
