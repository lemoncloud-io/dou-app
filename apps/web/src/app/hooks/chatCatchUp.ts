import { walkFeed, type FeedWalkPage, type FeedWalkRoom } from '@chatic/runtime-react';

export const CATCH_UP_LIMIT = 30;

export const CATCH_UP_MAX_NUMBERS = 250;

const UNSEEN_GAP_MAX = 10;

const FULL_PAGES = 5;

export const CATCH_UP_OLDER_LIMIT = (CATCH_UP_MAX_NUMBERS + UNSEEN_GAP_MAX) / FULL_PAGES;

export const CATCH_UP_OLDER_CONCURRENCY = 2;

export interface CatchUpInput {
    knownNo: number;
    fetchNewest: () => Promise<FeedWalkPage>;
    fetchOlder: (cursorNo: number, limit: number) => Promise<FeedWalkPage>;
    shouldContinue: () => boolean;
    room?: FeedWalkRoom;
}

export interface CatchUpResult {
    olderPages: number;
    latestNo: number;
    reachedCache: boolean;
}

const floorBelow = (first: FeedWalkPage, knownNo: number): number => {
    const boundedNo = (first.cursorNo ?? 0) - CATCH_UP_MAX_NUMBERS;
    return boundedNo - (knownNo + 1) > UNSEEN_GAP_MAX ? boundedNo : knownNo + 1;
};

export const catchUpChannel = async ({
    knownNo,
    fetchNewest,
    fetchOlder,
    shouldContinue,
    room,
}: CatchUpInput): Promise<CatchUpResult> => {
    if (knownNo <= 0) {
        const { latestNo } = await fetchNewest();
        return { olderPages: 0, latestNo, reachedCache: false };
    }
    let olderPages = 0;
    let latestNo = 0;
    const { reachedNo } = await walkFeed({
        floorNo: first => floorBelow(first, knownNo),
        limit: CATCH_UP_OLDER_LIMIT,
        fetch: async (cursorNo, limit) => {
            if (cursorNo === undefined) {
                const newest = await fetchNewest();
                latestNo = newest.latestNo;
                return newest;
            }
            const page = await fetchOlder(cursorNo, limit);
            olderPages += 1;
            return page;
        },
        shouldContinue,
        room,
    });
    return { olderPages, latestNo, reachedCache: reachedNo <= knownNo + 1 };
};

export type PageGate = <T>(task: () => Promise<T>) => Promise<T>;

export const createPageGate = (slots: number): PageGate => {
    let running = 0;
    const waiting: Array<() => void> = [];
    const release = () => {
        running -= 1;
        waiting.shift()?.();
    };
    return <T>(task: () => Promise<T>): Promise<T> =>
        new Promise<T>((resolve, reject) => {
            const start = () => {
                running += 1;
                task().then(resolve, reject).finally(release);
            };
            if (running < slots) start();
            else waiting.push(start);
        });
};
