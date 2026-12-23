import { uncoveredIn, walkFeed, type ChatRefreshResult, type FeedRange } from '@chatic/data-repositories';
import { slotKeyOf } from '@chatic/transport';

import { runtimeEngine } from '../init';
import { getCloudRepositories } from '../data/dataCommands';
import { getUidInCloud } from '../session/sessionReads';

const NEWEST_PAGE_SIZE = 20;

const UNSEEN_GAP_MAX = 10;

const LOCAL_READ_WAIT_MS = 5_000;

const NOTHING_COVERED: readonly FeedRange[] = [];

type NewestPage = Pick<ChatRefreshResult, 'fetchedCount' | 'latestNo' | 'cursorNo' | 'limit'>;

interface Landing {
    page: NewestPage;
    knownNo: number | null;
}

interface RoomFollow {
    pending: number;
    tail: Promise<void>;
    answered: FeedRange[];
    newest: Landing | null;
}

export const readNewestNo = async (cid: string, channelId: string): Promise<number | null> => {
    try {
        const cached = await getCloudRepositories(cid).chat.cacheReadList({ channelId });
        return (cached?.list ?? []).reduce((max, chat) => Math.max(max, chat.chatNo), 0);
    } catch {
        return null;
    }
};

const within = <T>(read: Promise<T>, fallback: T): Promise<T> =>
    new Promise(resolve => {
        const timer = setTimeout(() => resolve(fallback), LOCAL_READ_WAIT_MS);
        const settle = (value: T) => {
            clearTimeout(timer);
            resolve(value);
        };
        read.then(settle, () => settle(fallback));
    });

const readCovered = (cid: string, channelId: string): Promise<readonly FeedRange[]> => {
    let stop = (): void => undefined;
    const read = new Promise<readonly FeedRange[]>(resolve => {
        stop = getCloudRepositories(cid).chat.observeFeedCoverage(channelId, resolve);
    });
    return within(read, NOTHING_COVERED).finally(() => stop());
};

const oldestOf = (page: NewestPage): number => Math.max(1, page.cursorNo ?? 0);

const pageFloorOf = (page: NewestPage): number => {
    const isWhole = page.limit === undefined || page.limit >= NEWEST_PAGE_SIZE;
    return isWhole ? oldestOf(page) : Math.max(1, page.latestNo - NEWEST_PAGE_SIZE + 1);
};

const floorOf = async (
    cid: string,
    channelId: string,
    { page, knownNo }: Landing,
    answered: readonly FeedRange[]
): Promise<number> => {
    const oldest = oldestOf(page);
    const asked = Math.min(oldest, Math.max(pageFloorOf(page), (knownNo ?? 0) + 1));
    const lowest = knownNo === null ? asked : knownNo + 1;
    if (lowest >= oldest) return oldest;
    const covered = await readCovered(cid, channelId);
    const open = answered
        .reduce<
            FeedRange[]
        >((runs, range) => runs.flatMap(([low, high]) => uncoveredIn([range], low, high)), uncoveredIn(covered, lowest, oldest - 1))
        .filter(([, high]) => high >= asked - 1);
    if (open.length === 0) return oldest;
    if (asked - open[0][0] <= UNSEEN_GAP_MAX) return open[0][0];
    const inPage = open.find(([, high]) => high >= asked);
    return inPage ? Math.max(asked, inPage[0]) : oldest;
};

const followDown = async (
    cid: string,
    channelId: string,
    uid: string | null,
    landing: Landing,
    answered: FeedRange[]
): Promise<Landing> => {
    const { page, knownNo } = landing;
    const { chat } = getCloudRepositories(cid);
    let reached = oldestOf(page);
    await walkFeed<NewestPage>({
        floorNo: await floorOf(cid, channelId, landing, answered),
        limit: NEWEST_PAGE_SIZE,
        fetch: async (cursorNo, limit) => {
            if (cursorNo === undefined) return page;
            const older = await chat.refreshList({ channelId, cursorNo, limit }, { cursorIsRow: true });
            reached = Math.min(reached, oldestOf(older));
            return older;
        },
        shouldContinue: () =>
            getUidInCloud(cid) === uid && runtimeEngine().connection.snapshot().verifiedSlots.includes(slotKeyOf(cid)),
        room: { cid, uid: uid ?? undefined, channelId },
    }).catch(() => undefined);
    answered.push([reached, page.latestNo]);
    return { page: { ...page, cursorNo: reached, limit: undefined }, knownNo };
};

const follows = new Map<string, RoomFollow>();

export const followNewestPage = (
    cid: string,
    channelId: string,
    fetched: Promise<ChatRefreshResult | null>,
    known: number | Promise<number | null>
): void => {
    const uid = getUidInCloud(cid);
    const key = `${cid}|${uid ?? ''}|${channelId}`;
    const room = follows.get(key) ?? { pending: 0, tail: Promise.resolve(), answered: [], newest: null };
    follows.set(key, room);
    room.pending += 1;

    const follow = async (landing: Landing) => {
        const followed = await followDown(cid, channelId, uid, landing, room.answered);
        const isNewest = !room.newest || room.newest.page.latestNo <= landing.page.latestNo;
        if (isNewest) room.newest = followed;
        else if (room.newest) room.newest = await followDown(cid, channelId, uid, room.newest, room.answered);
    };
    const run = async () => {
        const page = await fetched;
        if (!page) return;
        const knownNo = await within(Promise.resolve(known), null);
        if (knownNo === 0 || page.latestNo <= (knownNo ?? 0)) return;
        const turn = room.tail.then(() => follow({ page, knownNo }));
        room.tail = turn.catch(() => undefined);
        await turn;
    };
    const leave = () => {
        room.pending -= 1;
        if (room.pending === 0) follows.delete(key);
    };
    void run().then(leave, leave);
};
