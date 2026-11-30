import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { waitUntilVerified } from '@chatic/runtime/api/connection';
import { isInJoinWindow, RELAY_CLOUD_ID, uncoveredIn, type DomainChat, type FeedRange } from '@chatic/data';

import { useCloudVerified } from '../../connection/hooks/useCloudVerified';
import { useRuntimeSocketState } from '../../connection/hooks/useRuntimeSocketState';
import { useSessionSelection } from '../../session/hooks/session/readers/useSessionSelection';
import { useUidInCloud } from '../../session/hooks/session/readers/useUidInCloud';
import { useChatSync } from '../../socket/sync/hooks/useSyncTarget';
import { useRuntimeRepositories } from './useRuntimeRepositories';

const LOAD_MORE_SIZE = 50;

const JUMP_WINDOW_PADDING = 20;

const LOAD_MORE_RETRY_BASE_MS = 2000;
const LOAD_MORE_RETRY_MAX_MS = 30000;

const WINDOW_LAND_TIMEOUT_MS = 5000;

const EMPTY_SETTLE_MS = 600;

const UNVERIFIED_CEILING_MS = 4000;

const RUN_STARTED_AT = Date.now();

const GAP_DIVIDER_MIN_MISSING = 11;

const NOTHING_COVERED: readonly FeedRange[] = [];

const NO_CHATS: DomainChat[] = [];

export interface ChatGap {
    olderNo: number;
    newerNo: number;
    missing: number;
}

export type ChatGapSide = 'newer' | 'older';

export const chatGapKey = (gap: Pick<ChatGap, 'olderNo' | 'newerNo'>): string => `${gap.olderNo}-${gap.newerNo}`;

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
}

export type ChatFeedWindowMemory = 'none' | 'read' | 'readWrite';

interface RememberedWindow {
    pageLimit: number;
    hasMore: boolean;
}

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
    }: ChatFeedParams
) => {
    const { chat: chatRepository } = runtime.data.useRuntimeRepositories();
    const cid = runtime.session.useSessionSelection().selectedCloudId || RELAY_CLOUD_ID;
    const { isVerified } = runtime.connection.useRuntimeSocketState();
    const isPrimeSlotVerified = runtime.connection.useCloudVerified(cid);

    const { prime, retryPrime } = runtime.sync.useChatSync(channelId);

    const uid = runtime.session.useUidInCloud(cid);
    const coverageKey = channelId ? `${cid}|${uid ?? ''}|${channelId}` : null;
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
    const covered = coverage && coverage.key === coverageKey ? coverage.covered : NOTHING_COVERED;

    useEffect(() => {
        coveredRef.current = NOTHING_COVERED;
        if (!coverageKey) return;
        return chatRepository.observeFeedCoverage(channelId, next => {
            coveredRef.current = next;
            setCoverage({ key: coverageKey, covered: next });
        });
    }, [chatRepository, channelId, coverageKey]);
    const [gapStatus, setGapStatus] = useState<ReadonlyMap<string, 'loading' | 'failed'>>(new Map());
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
        setGapStatus(new Map());
    }, [coverageKey, limit, readsMemory, releasePaging, endBackoff]);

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
            } catch {
                if (generation !== generationRef.current) return true;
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
        const numbers = chats
            .map(chat => chat.chatNo)
            .filter((chatNo): chatNo is number => !!chatNo && chatNo > 0)
            .sort((a, b) => a - b);
        const found: ChatGap[] = [];
        for (let index = 1; index < numbers.length; index += 1) {
            const olderNo = numbers[index - 1];
            const newerNo = numbers[index];
            if (newerNo - olderNo - 1 < GAP_DIVIDER_MIN_MISSING) continue;
            const missing = uncoveredIn(covered, olderNo + 1, newerNo - 1).reduce(
                (sum, [low, high]) => sum + high - low + 1,
                0
            );
            if (missing >= GAP_DIVIDER_MIN_MISSING) found.push({ olderNo, newerNo, missing });
        }
        return found;
    }, [chats, covered]);

    const fetchRange = useCallback(
        async (cursorNo: number, { cursorIsRow = false }: { cursorIsRow?: boolean } = {}): Promise<boolean> => {
            if (!channelId || !isVerified || rangeInFlightRef.current.has(cursorNo)) return false;
            rangeInFlightRef.current.add(cursorNo);
            const generation = generationRef.current;
            let held = 0;
            for (const chat of chatsRef.current) {
                if (chat.chatNo && chat.chatNo < cursorNo && chat.chatNo >= cursorNo - LOAD_MORE_SIZE) held += 1;
            }
            try {
                const result = await chatRepository.refreshList(
                    { channelId, cursorNo, limit: LOAD_MORE_SIZE },
                    { markMissingHidden: true, cursorIsRow }
                );
                if (generation !== generationRef.current) return false;
                const added = result.fetchedCount - held;
                if (added > 0) growWindow(added);
                return true;
            } finally {
                rangeInFlightRef.current.delete(cursorNo);
            }
        },
        [chatRepository, channelId, isVerified, growWindow]
    );

    const fillGap = useCallback(
        async (gap: ChatGap, side: ChatGapSide) => {
            const key = chatGapKey(gap);
            const open = uncoveredIn(coveredRef.current, gap.olderNo + 1, gap.newerNo - 1);
            if (open.length === 0) return;
            const cursorNo =
                side === 'newer' ? open[open.length - 1][1] + 1 : Math.min(open[0][0] + LOAD_MORE_SIZE, gap.newerNo);
            setGapStatus(previous => new Map(previous).set(key, 'loading'));
            const settle = (status?: 'failed') =>
                setGapStatus(previous => {
                    const next = new Map(previous);
                    if (status) next.set(key, status);
                    else next.delete(key);
                    return next;
                });
            try {
                await fetchRange(cursorNo, { cursorIsRow: cursorNo === gap.newerNo });
                settle();
            } catch {
                settle('failed');
            }
        },
        [channelId, fetchRange]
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
                sent => {
                    if (sent) recheckedRef.current.add(low);
                },
                () => recheckFailedAtRef.current.set(low, Date.now())
            );
        },
        [channelId, fetchRange]
    );

    const fetchThrough = useCallback(
        (chatNo: number): Promise<boolean> => fetchRange(chatNo + LOAD_MORE_SIZE),
        [fetchRange]
    );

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
