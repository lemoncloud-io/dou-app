import { feedCoverageKey, unfinishedFeed } from './feedCoverage';

const DEFAULT_MAX_REQUESTS = 50;

export interface FeedWalkPage {
    cursorNo?: number;
    fetchedCount: number;
    latestNo: number;
}

export interface FeedWalkRoom {
    cid?: string;
    uid?: string;
    channelId: string;
}

export interface FeedWalkInput<Page extends FeedWalkPage = FeedWalkPage> {
    cursorNo?: number;
    floorNo: number | ((first: Page) => number);
    limit: number;
    fetch: (cursorNo: number | undefined, limit: number, isFollowUp: boolean) => Promise<Page>;
    shouldContinue?: () => boolean;
    maxRequests?: number;
    room?: FeedWalkRoom;
}

export interface FeedWalkResult {
    fetchedCount: number;
    reachedNo: number;
    done: boolean;
}

export const walkFeed = async <Page extends FeedWalkPage>({
    cursorNo,
    floorNo,
    limit,
    fetch,
    shouldContinue = () => true,
    maxRequests = DEFAULT_MAX_REQUESTS,
    room,
}: FeedWalkInput<Page>): Promise<FeedWalkResult> => {
    const key = room && feedCoverageKey(room.cid, room.uid, room.channelId);
    const first = await fetch(cursorNo, limit, false);
    const floor = Math.max(1, typeof floorNo === 'number' ? floorNo : floorNo(first));

    let fetchedCount = first.fetchedCount;
    let above = cursorNo ?? first.latestNo + 1;
    let reachedNo = first.cursorNo ?? 0;
    const settle = () => {
        if (key) unfinishedFeed.remove(key, Math.max(1, reachedNo), above - 1);
    };
    const stop = (done: boolean): FeedWalkResult => {
        if (key && !done) unfinishedFeed.add(key, floor, reachedNo - 1);
        return { fetchedCount, reachedNo, done };
    };

    settle();
    if (cursorNo !== undefined && reachedNo >= cursorNo) {
        reachedNo = cursorNo;
        return stop(reachedNo <= floor);
    }
    for (let requests = 1; reachedNo > floor; requests += 1) {
        if (requests >= maxRequests || !shouldContinue()) return stop(false);
        above = reachedNo;
        let page: Page;
        try {
            page = await fetch(above, Math.min(limit, above - floor), true);
        } catch (error) {
            stop(false);
            throw error;
        }
        fetchedCount += page.fetchedCount;
        const next = page.cursorNo ?? 0;
        if (next >= above) return stop(false);
        reachedNo = next;
        settle();
    }
    return stop(true);
};
