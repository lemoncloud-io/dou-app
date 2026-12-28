import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { logger } from '@chatic/logger';
import { waitUntilVerified } from '@chatic/runtime/api/connection';
import {
    chatGapKey,
    isInJoinWindow,
    RELAY_CLOUD_ID,
    type ChatGap,
    type ChatGapSide,
    type DomainChat,
} from '@chatic/data-model';
import {
    feedCoverageKey,
    uncoveredIn,
    unfinishedFeed,
    walkFeed,
    type FeedRange,
    type FeedWalkResult,
} from '@chatic/data-repositories';

import { useCloudVerified } from '../../connection/hooks/useCloudVerified';
import { useRuntimeSocketState } from '../../connection/hooks/useRuntimeSocketState';
import { useSessionSelection } from '../../session/hooks/session/readers/useSessionSelection';
import { useUidInCloud } from '../../session/hooks/session/readers/useUidInCloud';
import { useChatSync } from '../../socket/sync/hooks/useSyncTarget';
import { useAnnounceUserFeed } from './userFeedActivity';
import { useRuntimeRepositories } from './useRuntimeRepositories';

const LOAD_MORE_SIZE = 50;

const JUMP_WINDOW_PADDING = 20;

const LOAD_MORE_RETRY_BASE_MS = 2000;
const LOAD_MORE_RETRY_MAX_MS = 30000;

const WINDOW_LAND_TIMEOUT_MS = 5000;

const EMPTY_SETTLE_MS = 600;

const UNVERIFIED_CEILING_MS = 4000;

const RUN_STARTED_AT = performance.timeOrigin;

const GAP_DIVIDER_MIN_MISSING = 11;

const HOLE_REQUEST_BUDGET = 50;

const NOTHING_COVERED: readonly FeedRange[] = [];

const NO_CHATS: DomainChat[] = [];

export interface LoadMoreOptions {
    immediate?: boolean;
    waitForSocketMs?: number;
}

export interface ChatFeedParams {
    channelId: string;
    limit: number;
    joinedNo?: number;
    readingHistoryRef?: { readonly current: boolean };
    includeUnsent?: boolean;
    windowMemory?: ChatFeedWindowMemory;
    pagePastEmpty?: boolean;
    headChatNo?: number;
    fillHoles?: boolean;
}

export type ChatFeedWindowMemory = 'none' | 'read' | 'readWrite';

interface RememberedWindow {
    pageLimit: number;
    hasMore: boolean;
}

interface HoleVisit {
    askedUnder: Map<number, number>;
    failedAt: Map<number, number>;
    requests: number;
    isWalking: boolean;
    screens: Set<() => void>;
    retryTimer?: ReturnType<typeof setTimeout>;
}

const holeVisits = new Map<string, HoleVisit>();

const joinHoleVisit = (key: string, onTurn: () => void): (() => void) => {
    const visit: HoleVisit = holeVisits.get(key) ?? {
        askedUnder: new Map(),
        failedAt: new Map(),
        requests: 0,
        isWalking: false,
        screens: new Set(),
    };
    holeVisits.set(key, visit);
    visit.screens.add(onTurn);
    return () => {
        visit.screens.delete(onTurn);
        if (visit.screens.size > 0) return;
        clearTimeout(visit.retryTimer);
        if (holeVisits.get(key) === visit) holeVisits.delete(key);
    };
};

interface GapFill {
    range: FeedRange;
    status: 'loading' | 'failed';
}

const chatNumbersOf = (chats: readonly DomainChat[]): number[] =>
    chats
        .map(chat => chat.chatNo)
        .filter((chatNo): chatNo is number => !!chatNo && chatNo > 0)
        .sort((a, b) => a - b);

const overlaps = (ranges: readonly FeedRange[], others: readonly FeedRange[]): boolean =>
    ranges.some(([low, high]) => others.some(([otherLow, otherHigh]) => low <= otherHigh && high >= otherLow));

const rememberedWindows = new Map<string, RememberedWindow>();

export interface ChatFeedGroups {
    data: { useRuntimeRepositories: typeof useRuntimeRepositories };
    session: { useSessionSelection: typeof useSessionSelection; useUidInCloud: typeof useUidInCloud };
    connection: {
        useCloudVerified: typeof useCloudVerified;
        useRuntimeSocketState: typeof useRuntimeSocketState;
        waitUntilVerified: typeof waitUntilVerified;
    };
    sync: { useChatSync: typeof useChatSync };
}

const liveChatFeedGroups = (): ChatFeedGroups => ({
    data: { useRuntimeRepositories },
    session: { useSessionSelection, useUidInCloud },
    connection: { useCloudVerified, useRuntimeSocketState, waitUntilVerified },
    sync: { useChatSync },
});

const useChatFeedOver = (
    runtime: ChatFeedGroups,
    {
        channelId,
        limit,
        joinedNo,
        readingHistoryRef,
        includeUnsent = false,
        windowMemory = 'none',
        pagePastEmpty = false,
        headChatNo,
        fillHoles = false,
    }: ChatFeedParams
) => {
    const { chat: chatRepository } = runtime.data.useRuntimeRepositories();
    const cid = runtime.session.useSessionSelection().selectedCloudId || RELAY_CLOUD_ID;
    const { isVerified } = runtime.connection.useRuntimeSocketState();
    const isPrimeSlotVerified = runtime.connection.useCloudVerified(cid);

    const { prime, retryPrime } = runtime.sync.useChatSync(channelId);

    const uid = runtime.session.useUidInCloud(cid);
    const coverageKey = channelId ? feedCoverageKey(cid, uid ?? undefined, channelId) : null;
    const readsMemory = windowMemory !== 'none';
    const rememberedOf = (key: string | null): RememberedWindow | undefined =>
        readsMemory && key ? rememberedWindows.get(key) : undefined;
    const [cachedChats, setCachedChats] = useState<DomainChat[]>([]);
    const [windowScope, setWindowScope] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasMore, setHasMore] = useState(() => rememberedOf(coverageKey)?.hasMore ?? true);
    const [pageLimit, setPageLimit] = useState(() => rememberedOf(coverageKey)?.pageLimit ?? limit);
    const [jumpLimit, setJumpLimit] = useState(0);
    const observeLimit = Math.max(pageLimit, jumpLimit);
    const [isBackingOff, setIsBackingOff] = useState(false);
    const [loadMoreFailed, setLoadMoreFailed] = useState(false);
    const coverageKeyRef = useRef(coverageKey);
    coverageKeyRef.current = coverageKey;
    const rememberedOfRef = useRef(rememberedOf);
    rememberedOfRef.current = rememberedOf;
    const [coverage, setCoverage] = useState<{ key: string; covered: readonly FeedRange[] } | null>(null);
    const coveredRef = useRef<readonly FeedRange[]>(NOTHING_COVERED);
    const isCoverageRead = !!coverage && coverage.key === coverageKey;
    const covered = isCoverageRead ? coverage.covered : NOTHING_COVERED;
    const [unfinished, setUnfinished] = useState<readonly FeedRange[]>(NOTHING_COVERED);

    useEffect(() => {
        coveredRef.current = NOTHING_COVERED;
        if (!coverageKey) return;
        return chatRepository.observeFeedCoverage(channelId, next => {
            coveredRef.current = next;
            setCoverage({ key: coverageKey, covered: next });
        });
    }, [chatRepository, channelId, coverageKey]);

    // ratchet-allow useEffect -- subscribes to the ranges a walk left open, a store outside React
    useEffect(() => {
        if (!coverageKey) return setUnfinished(NOTHING_COVERED);
        setUnfinished(unfinishedFeed.covered(coverageKey));
        return unfinishedFeed.subscribe(coverageKey, setUnfinished);
    }, [coverageKey]);
    const [gapFills, setGapFills] = useState<readonly GapFill[]>([]);
    const gapFillsRef = useRef<readonly GapFill[]>([]);
    const changeGapFills = useCallback((change: (fills: readonly GapFill[]) => readonly GapFill[]) => {
        gapFillsRef.current = change(gapFillsRef.current);
        setGapFills(gapFillsRef.current);
    }, []);
    const rangeInFlightRef = useRef(new Set<number>());

    const loadingMoreRef = useRef(false);
    const awaitingLimitRef = useRef<number | null>(null);
    const landTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const pendingPageRef = useRef<{ cursorNo: number; isLast: boolean } | null>(null);
    const lastCursorRef = useRef<number | null>(null);
    const failuresRef = useRef(0);
    const backingOffRef = useRef(false);
    const retryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const newestNoRef = useRef(0);
    const generationRef = useRef(0);
    const floorRef = useRef<{ scope: string | null; no: number }>({ scope: null, no: 0 });
    const headChatNoRef = useRef(headChatNo);
    headChatNoRef.current = headChatNo;

    const isOtherChannelWindow = windowScope !== null && windowScope !== coverageKey;
    const windowChats = isOtherChannelWindow ? NO_CHATS : cachedChats;
    const isWindowLoading = isLoading || isOtherChannelWindow;
    const chats = useMemo(() => windowChats.filter(chat => isInJoinWindow(chat, joinedNo)), [windowChats, joinedNo]);

    const cachedNewestNo = useMemo(
        () => windowChats.reduce((max, chat) => (chat.chatNo && chat.chatNo > max ? chat.chatNo : max), 0),
        [windowChats]
    );

    const chatsRef = useRef<DomainChat[]>(chats);
    chatsRef.current = chats;
    const observeLimitRef = useRef(observeLimit);
    observeLimitRef.current = observeLimit;
    const pageLimitRef = useRef(pageLimit);
    pageLimitRef.current = pageLimit;
    const jumpLimitRef = useRef(jumpLimit);
    jumpLimitRef.current = jumpLimit;

    const growWindow = useCallback((rows: number) => {
        if (jumpLimitRef.current > pageLimitRef.current) setJumpLimit(prev => prev + rows);
        else setPageLimit(prev => prev + rows);
    }, []);

    const releasePaging = useCallback(() => {
        awaitingLimitRef.current = null;
        pendingPageRef.current = null;
        clearTimeout(landTimerRef.current);
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
    }, []);

    const settlePage = useCallback(() => {
        const page = pendingPageRef.current;
        if (page) {
            lastCursorRef.current = page.cursorNo;
            if (page.isLast) setHasMore(false);
        }
        releasePaging();
    }, [releasePaging]);

    const endBackoff = useCallback(() => {
        failuresRef.current = 0;
        clearTimeout(retryTimerRef.current);
        backingOffRef.current = false;
        setIsBackingOff(false);
    }, []);

    useEffect(() => {
        generationRef.current += 1;
        setCachedChats([]);
        setWindowScope(null);
        setIsLoading(true);
        const restored = rememberedOfRef.current(coverageKey);
        setHasMore(restored?.hasMore ?? true);
        setPageLimit(restored?.pageLimit ?? limit);
        setJumpLimit(0);
        setLoadMoreFailed(false);
        releasePaging();
        endBackoff();
        lastCursorRef.current = null;
        newestNoRef.current = 0;
        rangeInFlightRef.current = new Set();
        changeGapFills(() => []);
    }, [coverageKey, limit, readsMemory, releasePaging, endBackoff, changeGapFills]);

    // ratchet-allow useEffect -- keeps how far back a room was paged, for the next visit, when the app asks
    useEffect(() => {
        if (windowMemory === 'readWrite' && coverageKey && windowScope === coverageKey) {
            rememberedWindows.set(coverageKey, { pageLimit, hasMore });
        }
    }, [windowMemory, coverageKey, windowScope, pageLimit, hasMore]);

    useEffect(
        () => () => {
            generationRef.current += 1;
            clearTimeout(landTimerRef.current);
            clearTimeout(retryTimerRef.current);
        },
        []
    );

    useEffect(() => {
        if (!channelId) return;
        const query = includeUnsent
            ? { channelId, limit: observeLimit, includeUnsent }
            : { channelId, limit: observeLimit };
        return chatRepository.observeList(query, result => {
            const list = result?.list ?? [];
            setCachedChats(list);
            setWindowScope(coverageKey);
            setIsLoading(false);

            let newestNo = 0;
            for (const chat of list) if (chat.chatNo && chat.chatNo > newestNo) newestNo = chat.chatNo;
            const previousNewestNo = newestNoRef.current;
            if (newestNo > previousNewestNo) {
                newestNoRef.current = newestNo;
                const isReadingHistory = readingHistoryRef ? readingHistoryRef.current : true;
                if (previousNewestNo > 0 && observeLimit > limit && isReadingHistory) {
                    let arrived = 0;
                    for (const chat of list) if (chat.chatNo && chat.chatNo > previousNewestNo) arrived += 1;
                    growWindow(arrived);
                }
            }

            if (awaitingLimitRef.current !== null && observeLimit >= awaitingLimitRef.current) settlePage();
        });
    }, [
        chatRepository,
        channelId,
        coverageKey,
        observeLimit,
        limit,
        includeUnsent,
        readingHistoryRef,
        growWindow,
        settlePage,
    ]);

    const [emptySettled, setEmptySettled] = useState<{ scope: string; as: 'empty' | 'failed' } | null>(null);
    const isColdWindow = !!coverageKey && !isWindowLoading && windowChats.length === 0;
    const coldWait = isColdWindow && prime !== 'failed';
    const waitsOnSocket = prime === 'pending' && !isPrimeSlotVerified;
    // ratchet-allow useEffect -- a cold room trusts an empty cache only after its prime settles, on a timer
    useEffect(() => {
        if (!coldWait || !coverageKey || (prime === 'pending' && !waitsOnSocket)) return;
        const as = prime === 'ready' ? 'empty' : 'failed';
        const timer = setTimeout(
            () => setEmptySettled({ scope: coverageKey, as }),
            as === 'empty' ? EMPTY_SETTLE_MS : UNVERIFIED_CEILING_MS
        );
        return () => clearTimeout(timer);
    }, [coldWait, coverageKey, prime, waitsOnSocket]);
    const settledAs = emptySettled?.scope === coverageKey ? emptySettled.as : null;
    const loadFailed = isColdWindow && (prime === 'failed' || (prime === 'pending' && settledAs === 'failed'));
    const isFeedLoading = isWindowLoading || (coldWait && !loadFailed && !(prime === 'ready' && settledAs === 'empty'));

    const retryLoad = useCallback(() => {
        setEmptySettled(null);
        retryPrime();
    }, [retryPrime]);

    const loadMore = useCallback(
        async ({ immediate = false, waitForSocketMs }: LoadMoreOptions = {}): Promise<boolean> => {
            const waitsForSocket = waitForSocketMs !== undefined;
            if (!channelId || !hasMore || loadingMoreRef.current) return true;
            if (!isVerified && !waitsForSocket) return true;
            if (backingOffRef.current && !immediate) return true;
            let oldestNo = Infinity;
            for (const chat of chatsRef.current) {
                if (chat.chatNo && chat.chatNo > 0 && chat.chatNo < oldestNo) oldestNo = chat.chatNo;
            }
            const oldestRowNo = oldestNo;
            const scope = coverageKeyRef.current;
            if (pagePastEmpty) {
                if (floorRef.current.scope === scope && floorRef.current.no > 0) {
                    oldestNo = Math.min(oldestNo, floorRef.current.no);
                }
                if (!Number.isFinite(oldestNo) && headChatNoRef.current) oldestNo = headChatNoRef.current + 1;
            }
            if (!Number.isFinite(oldestNo)) return true;
            if (oldestNo <= (joinedNo ?? 0) + 1) {
                setHasMore(false);
                return true;
            }
            if (oldestNo === lastCursorRef.current) {
                setHasMore(false);
                return true;
            }

            const generation = generationRef.current;
            loadingMoreRef.current = true;
            setIsLoadingMore(true);
            setLoadMoreFailed(false);

            const pageLow = Math.max(1, oldestNo - LOAD_MORE_SIZE);
            if (uncoveredIn(coveredRef.current, pageLow, oldestNo - 1).length === 0) {
                const below = await chatRepository
                    .cacheReadList({ channelId, cursorNo: oldestNo, limit: 1 })
                    .catch(() => null);
                if (generation !== generationRef.current) return true;
                if ((below?.list?.[0]?.chatNo ?? 0) >= pageLow) {
                    pendingPageRef.current = { cursorNo: oldestNo, isLast: pageLow <= (joinedNo ?? 0) + 1 };
                    awaitingLimitRef.current = observeLimitRef.current + LOAD_MORE_SIZE;
                    growWindow(LOAD_MORE_SIZE);
                    clearTimeout(landTimerRef.current);
                    landTimerRef.current = setTimeout(releasePaging, WINDOW_LAND_TIMEOUT_MS);
                    return true;
                }
            }

            if (waitsForSocket) {
                await runtime.connection.waitUntilVerified(null, waitForSocketMs);
                if (generation !== generationRef.current) return true;
            }

            try {
                let cursorNo = oldestNo;
                let result =
                    oldestNo === oldestRowNo
                        ? await chatRepository.refreshList(
                              { channelId, cursorNo, limit: LOAD_MORE_SIZE },
                              { cursorIsRow: true }
                          )
                        : await chatRepository.refreshList({ channelId, cursorNo, limit: LOAD_MORE_SIZE });
                const noteFloor = () => {
                    if (pagePastEmpty && (result.cursorNo ?? 0) > 0) {
                        floorRef.current = { scope, no: result.cursorNo ?? 0 };
                    }
                };
                noteFloor();
                while (
                    pagePastEmpty &&
                    result.fetchedCount === 0 &&
                    (result.cursorNo ?? 0) > 0 &&
                    (result.cursorNo ?? 0) < cursorNo &&
                    generation === generationRef.current
                ) {
                    cursorNo = result.cursorNo ?? 0;
                    result = await chatRepository.refreshList({ channelId, cursorNo, limit: LOAD_MORE_SIZE });
                    noteFloor();
                }
                if (generation !== generationRef.current) return true;
                endBackoff();
                setLoadMoreFailed(false);
                if (result.fetchedCount === 0) {
                    setHasMore(false);
                    releasePaging();
                    return true;
                }
                pendingPageRef.current = { cursorNo: oldestNo, isLast: result.cursorNo === 0 };
                awaitingLimitRef.current = observeLimitRef.current + result.fetchedCount;
                growWindow(result.fetchedCount);
                clearTimeout(landTimerRef.current);
                landTimerRef.current = setTimeout(releasePaging, WINDOW_LAND_TIMEOUT_MS);
                return true;
            } catch (error) {
                if (generation !== generationRef.current) return true;
                if (failuresRef.current === 0) {
                    logger.error('chat.history_failed', 'Older messages could not be loaded', { error });
                }
                setLoadMoreFailed(true);
                failuresRef.current += 1;
                const wait = Math.min(LOAD_MORE_RETRY_MAX_MS, LOAD_MORE_RETRY_BASE_MS * 2 ** (failuresRef.current - 1));
                backingOffRef.current = true;
                setIsBackingOff(true);
                clearTimeout(retryTimerRef.current);
                retryTimerRef.current = setTimeout(() => {
                    backingOffRef.current = false;
                    setIsBackingOff(false);
                }, wait);
                releasePaging();
                return false;
            }
        },
        [
            chatRepository,
            channelId,
            hasMore,
            isBackingOff,
            isVerified,
            joinedNo,
            pagePastEmpty,
            growWindow,
            releasePaging,
            endBackoff,
        ]
    );

    const loadUntil = useCallback((targetNo: number): boolean => {
        if (!Number.isFinite(targetNo) || targetNo <= 0) return false;

        let newestNo = 0;
        for (const chat of chatsRef.current) {
            if (chat.chatNo != null && chat.chatNo > newestNo) newestNo = chat.chatNo;
        }
        if (newestNo <= targetNo) return false;

        const needed = newestNo - targetNo + JUMP_WINDOW_PADDING;
        if (needed <= observeLimitRef.current) return false;

        setJumpLimit(prev => Math.max(prev, needed));
        return true;
    }, []);

    const gaps = useMemo<ChatGap[]>(() => {
        const numbers = chatNumbersOf(chats);
        const found: ChatGap[] = [];
        for (let index = 1; index < numbers.length; index += 1) {
            const olderNo = numbers[index - 1];
            const newerNo = numbers[index];
            if (newerNo - olderNo - 1 < (unfinished.length > 0 ? 1 : GAP_DIVIDER_MIN_MISSING)) continue;
            const open = uncoveredIn(covered, olderNo + 1, newerNo - 1);
            const missing = open.reduce((sum, [low, high]) => sum + high - low + 1, 0);
            if (missing >= GAP_DIVIDER_MIN_MISSING || overlaps(open, unfinished)) {
                found.push({ olderNo, newerNo, missing });
            }
        }
        return found;
    }, [chats, covered, unfinished]);

    const gapStatus = useMemo<ReadonlyMap<string, 'loading' | 'failed'>>(() => {
        const found = new Map<string, 'loading' | 'failed'>();
        for (const gap of gaps) {
            const inside = gapFills.filter(({ range }) => overlaps([range], [[gap.olderNo + 1, gap.newerNo - 1]]));
            const fill = inside.find(({ status }) => status === 'loading') ?? inside[0];
            if (fill) found.set(chatGapKey(gap), fill.status);
        }
        return found;
    }, [gaps, gapFills]);

    const fetchRange = useCallback(
        async (
            cursorNo: number,
            { cursorIsRow = false }: { cursorIsRow?: boolean } = {}
        ): Promise<FeedWalkResult | null> => {
            if (!channelId || !isVerified || rangeInFlightRef.current.has(cursorNo)) return null;
            rangeInFlightRef.current.add(cursorNo);
            const inFlight = rangeInFlightRef.current;
            const generation = generationRef.current;
            const isCurrent = () => generation === generationRef.current;
            const floorNo = Math.max(1, cursorNo - LOAD_MORE_SIZE);
            const heldNumbers = chatNumbersOf(chatsRef.current).filter(no => no < cursorNo && no >= floorNo);
            let fetched = 0;
            let reachedNo = cursorNo;
            try {
                const result = await walkFeed({
                    cursorNo,
                    floorNo,
                    limit: LOAD_MORE_SIZE,
                    fetch: async (from, limit, isFollowUp) => {
                        const page = await chatRepository.refreshList(
                            { channelId, cursorNo: from, limit },
                            { markMissingHidden: true, cursorIsRow: isFollowUp || cursorIsRow }
                        );
                        fetched += page.fetchedCount;
                        reachedNo = page.cursorNo ?? 0;
                        return page;
                    },
                    shouldContinue: isCurrent,
                    room: { cid, uid: uid ?? undefined, channelId },
                });
                return isCurrent() ? result : null;
            } finally {
                inFlight.delete(cursorNo);
                const held = heldNumbers.filter(no => no >= reachedNo).length;
                if (isCurrent() && fetched > held) growWindow(fetched - held);
            }
        },
        [chatRepository, channelId, cid, uid, isVerified, growWindow]
    );

    const fillGap = useCallback(
        async (gap: ChatGap, side: ChatGapSide) => {
            const open = uncoveredIn(coveredRef.current, gap.olderNo + 1, gap.newerNo - 1);
            if (open.length === 0) return;
            const cursorNo =
                side === 'newer' ? open[open.length - 1][1] + 1 : Math.min(open[0][0] + LOAD_MORE_SIZE, gap.newerNo);
            const range: FeedRange = [Math.max(1, cursorNo - LOAD_MORE_SIZE), cursorNo - 1];
            const isApart = (other: GapFill) => !overlaps([other.range], [range]);
            if (gapFillsRef.current.some(other => other.status === 'loading' && !isApart(other))) return;
            const fill: GapFill = { range, status: 'loading' };
            changeGapFills(fills => [...fills.filter(isApart), fill]);
            const settle = (isFailed: boolean) =>
                changeGapFills(fills =>
                    fills.flatMap(other => (other !== fill ? [other] : isFailed ? [{ range, status: 'failed' }] : []))
                );
            try {
                const result = await fetchRange(cursorNo, { cursorIsRow: cursorNo === gap.newerNo });
                settle(!!result && !result.done);
            } catch {
                settle(true);
            }
        },
        [fetchRange, changeGapFills]
    );

    const recheckedRef = useRef(new Set<number>());
    const recheckFailedAtRef = useRef(new Map<number, number>());
    useEffect(() => {
        recheckedRef.current = new Set();
        recheckFailedAtRef.current = new Map();
    }, [channelId]);

    const revalidateAround = useCallback(
        (chatNo: number) => {
            if (!channelId || !chatNo || chatNo <= 0) return;
            const writtenAt = chatsRef.current.find(chat => chat.chatNo === chatNo)?.__cacheMeta?.lastSyncedAt;
            if (writtenAt && writtenAt >= RUN_STARTED_AT) return;
            const low = Math.floor((chatNo - 1) / LOAD_MORE_SIZE) * LOAD_MORE_SIZE + 1;
            const high = low + LOAD_MORE_SIZE - 1;
            if (recheckedRef.current.has(low)) return;
            if (uncoveredIn(coveredRef.current, low, high).length === 0) return;
            const failedAt = recheckFailedAtRef.current.get(low);
            if (failedAt && Date.now() - failedAt < LOAD_MORE_RETRY_MAX_MS) return;
            fetchRange(high + 1).then(
                result => {
                    if (result?.done) recheckedRef.current.add(low);
                    else if (result) recheckFailedAtRef.current.set(low, Date.now());
                },
                () => recheckFailedAtRef.current.set(low, Date.now())
            );
        },
        [channelId, fetchRange]
    );

    const fetchThrough = useCallback(
        async (chatNo: number): Promise<boolean> => (await fetchRange(chatNo + LOAD_MORE_SIZE)) !== null,
        [fetchRange]
    );

    useAnnounceUserFeed(cid, channelId, isFeedLoading || isLoadingMore || [...gapStatus.values()].includes('loading'));

    const [holeTurn, setHoleTurn] = useState(0);
    // ratchet-allow useEffect -- joins the room's one record of holes asked for, shared by every screen showing it
    useEffect(() => {
        if (!fillHoles || !coverageKey) return;
        return joinHoleVisit(coverageKey, () => setHoleTurn(turn => turn + 1));
    }, [fillHoles, coverageKey]);

    // ratchet-allow useEffect -- asks the server for numbers missing between two shown rows, when the app wants them
    useEffect(() => {
        const visit = fillHoles && coverageKey ? holeVisits.get(coverageKey) : undefined;
        if (!visit || !coverageKey || !channelId || !isVerified || !isCoverageRead || visit.isWalking) return;
        if (visit.requests >= HOLE_REQUEST_BUDGET) return;
        const numbers = chatNumbersOf(chats);
        const openBelow = (index: number): FeedRange[] => {
            const olderNo = numbers[index - 1];
            if ((visit.askedUnder.get(olderNo) ?? 0) >= observeLimit) return [];
            if (Date.now() - (visit.failedAt.get(olderNo) ?? 0) < LOAD_MORE_RETRY_MAX_MS) return [];
            return uncoveredIn(covered, olderNo + 1, numbers[index] - 1);
        };
        let index = numbers.length - 1;
        while (index > 0 && openBelow(index).length === 0) index -= 1;
        if (index <= 0) return;

        const open = openBelow(index);
        const olderNo = numbers[index - 1];
        const newerCount = numbers.length - index;
        let landed = 0;
        const isLive = () => holeVisits.get(coverageKey) === visit;
        const isWindowFull = () => newerCount + landed >= observeLimitRef.current;
        const takeTurn = () => visit.screens.forEach(onTurn => onTurn());
        visit.isWalking = true;
        walkFeed({
            cursorNo: open[open.length - 1][1] + 1,
            floorNo: open[0][0],
            limit: LOAD_MORE_SIZE,
            fetch: async (cursorNo, limit) => {
                visit.requests += 1;
                const page = await chatRepository.refreshList(
                    { channelId, cursorNo, limit },
                    { markMissingHidden: true, cursorIsRow: true }
                );
                landed += page.fetchedCount;
                return page;
            },
            shouldContinue: () => isLive() && visit.requests < HOLE_REQUEST_BUDGET && !isWindowFull(),
            room: { cid, uid: uid ?? undefined, channelId },
        })
            .then(
                ({ done }) => {
                    visit.askedUnder.set(olderNo, !done && isWindowFull() ? observeLimitRef.current : Infinity);
                },
                () => {
                    visit.failedAt.set(olderNo, Date.now());
                    clearTimeout(visit.retryTimer);
                    if (isLive()) visit.retryTimer = setTimeout(takeTurn, LOAD_MORE_RETRY_MAX_MS);
                }
            )
            .finally(() => {
                visit.isWalking = false;
                takeTurn();
            });
    }, [
        fillHoles,
        chatRepository,
        channelId,
        cid,
        uid,
        coverageKey,
        isVerified,
        isCoverageRead,
        covered,
        chats,
        observeLimit,
        holeTurn,
    ]);

    const isFetched = useCallback(
        (chatNo: number): boolean => uncoveredIn(covered, chatNo, chatNo).length === 0,
        [covered]
    );

    return {
        chats,
        cachedNewestNo,
        isCacheRead: !isLoading && windowScope === coverageKey,
        isLoading: isFeedLoading,
        isCacheLoading: isWindowLoading,
        loadFailed,
        retryLoad,
        isLoadingMore,
        loadMoreFailed,
        hasMore,
        canLoadMore: isVerified,
        isThreadStartLoaded: !hasMore || chats.length < pageLimit,
        loadMore,
        loadUntil,
        gaps,
        gapStatus,
        fillGap,
        revalidateAround,
        fetchThrough,
        isFetched,
    };
};

export const createChatFeedHook =
    (groups: () => ChatFeedGroups) =>
    (params: ChatFeedParams): ReturnType<typeof useChatFeedOver> =>
        useChatFeedOver(groups(), params);

export const useChatFeed = createChatFeedHook(liveChatFeedGroups);

export type ChatFeed = ReturnType<typeof useChatFeed>;
