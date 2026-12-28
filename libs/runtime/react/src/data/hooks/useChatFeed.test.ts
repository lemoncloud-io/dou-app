import { act, renderHook, waitFor } from '@testing-library/react';

import type { DomainChat } from '@chatic/data-model';
import { unfinishedFeed } from '@chatic/data-repositories';
import { logger } from '@chatic/logger';

import { useCloudVerified } from '../../connection/hooks/useCloudVerified';
import { useRuntimeSocketState } from '../../connection/hooks/useRuntimeSocketState';
import { useSessionSelection } from '../../session/hooks/session/readers/useSessionSelection';
import { useUidInCloud } from '../../session/hooks/session/readers/useUidInCloud';
import { useChatSync } from '../../socket/sync/hooks/useSyncTarget';
import { useChatFeed, type ChatFeedParams } from './useChatFeed';
import { useRuntimeRepositories } from './useRuntimeRepositories';

jest.mock('./useRuntimeRepositories', () => ({ useRuntimeRepositories: jest.fn() }));
jest.mock('../../connection/hooks/useCloudVerified', () => ({ useCloudVerified: jest.fn() }));
jest.mock('../../connection/hooks/useRuntimeSocketState', () => ({ useRuntimeSocketState: jest.fn() }));
jest.mock('@chatic/runtime/api/connection', () => ({ waitUntilVerified: jest.fn().mockResolvedValue(true) }));
jest.mock('../../session/hooks/session/readers/useSessionSelection', () => ({ useSessionSelection: jest.fn() }));
jest.mock('../../session/hooks/session/readers/useUidInCloud', () => ({ useUidInCloud: jest.fn() }));
jest.mock('../../socket/sync/hooks/useSyncTarget', () => ({ useChatSync: jest.fn() }));

const PRIME_CLOUD = 'cloud-a';
const socketVerified = (isVerified: boolean) => {
    (useRuntimeSocketState as jest.Mock).mockReturnValue({ isVerified });
    (useCloudVerified as jest.Mock).mockImplementation((cid: string) => cid === PRIME_CLOUD && isVerified);
};

const runtime = {
    data: { useRuntimeRepositories },
    sync: { useChatSync },
    session: { useSessionSelection, useUidInCloud },
};

const useChannelHeadRefresh = jest.fn();

const sortKey = (chat: DomainChat): number => (chat.chatNo && chat.chatNo > 0 ? chat.chatNo : Number.POSITIVE_INFINITY);

const useChats = ({ channelChatNo, ...params }: ChatFeedParams & { channelChatNo?: number }) => {
    const { chats, cachedNewestNo, isCacheRead, ...feed } = useChatFeed(params);
    useChannelHeadRefresh({ channelId: params.channelId, channelChatNo, cachedNewestNo, isCacheRead });
    const messages = [...chats].sort((a, b) => sortKey(a) - sortKey(b) || (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0));
    return {
        ...feed,
        messages,
        rawChats: chats,
        isEmpty: !feed.isLoading && !feed.loadFailed && messages.length === 0,
    };
};

const chatObserveList = jest.fn();
const chatRefreshList = jest.fn();
const coverage = (() => {
    let ranges: Array<[string, number, number]> = [];
    const listeners = new Map<string, Set<(covered: Array<[number, number]>) => void>>();
    const covered = (channelId: string): Array<[number, number]> =>
        ranges
            .filter(([id]) => id === channelId)
            .map(([, low, high]): [number, number] => [low, high])
            .sort((a, b) => a[0] - b[0]);
    return {
        add: (channelId: string, low: number, high: number) => {
            ranges.push([channelId, low, high]);
            listeners.get(channelId)?.forEach(listener => listener(covered(channelId)));
        },
        clear: () => {
            ranges = [];
            listeners.clear();
        },
        covered,
        subscribe: (channelId: string, listener: (covered: Array<[number, number]>) => void) => {
            const set = listeners.get(channelId) ?? new Set();
            set.add(listener);
            listeners.set(channelId, set);
            return () => set.delete(listener);
        },
    };
})();
const retryPrime = jest.fn();

const chat = (fields: Partial<DomainChat>): DomainChat => fields as unknown as DomainChat;

const seedChats = (chats: DomainChat[]) =>
    chatObserveList.mockImplementation((_query, cb) => {
        cb({ list: chats });
        return () => undefined;
    });

const observeCoverage = (channelId: string, callback: (covered: Array<[number, number]>) => void) => {
    const stop = coverage.subscribe(channelId, callback);
    callback(coverage.covered(channelId));
    return stop;
};

beforeEach(() => {
    jest.clearAllMocks();
    chatRefreshList.mockResolvedValue({ fetchedCount: 0 });
    coverage.clear();
    unfinishedFeed.clear();
    (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
        chat: {
            observeList: chatObserveList,
            refreshList: chatRefreshList,
            observeFeedCoverage: observeCoverage,
        },
    });
    (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedCloudId: 'cloud-a' });
    (runtime.session.useUidInCloud as jest.Mock).mockReturnValue('me');
    socketVerified(true);
    (runtime.sync.useChatSync as jest.Mock).mockReturnValue({ prime: 'ready', retryPrime });
});

describe('useChatFeed — paging', () => {
    it('메시지가 없고 로딩이 끝나면 isEmpty=true', () => {
        jest.useFakeTimers();
        seedChats([]);
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        act(() => {
            jest.advanceTimersByTime(600);
        });
        expect(result.current.isEmpty).toBe(true);
        jest.useRealTimers();
    });

    it('입장 시 직접 refreshList를 호출하지 않는다 (초기 로드는 sync 계층이 소유)', () => {
        seedChats([]);
        renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(chatRefreshList).not.toHaveBeenCalled();
    });

    it('loadMore: 가장 오래된 chatNo를 cursor로 넘기고, fetchedCount 0이면 hasMore=false', async () => {
        seedChats([chat({ id: 'a', chatNo: 5, ownerId: 'u1', createdAtMs: 100 })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 0, cursorNo: 5 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(async () => {
            await result.current.loadMore();
        });

        expect(chatRefreshList).toHaveBeenCalledWith(
            { channelId: 'c1', cursorNo: 5, limit: 50 },
            { cursorIsRow: true }
        );
        await waitFor(() => expect(result.current.hasMore).toBe(false));
    });

    it('캐시가 요청한 페이지를 못 채우면 loadMore 없이도 스레드 시작으로 본다', () => {
        seedChats([chat({ id: 'a', chatNo: 1, ownerId: 'u1', createdAtMs: 100 })]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.hasMore).toBe(true);
        expect(result.current.isThreadStartLoaded).toBe(true);
    });

    it('페이지가 가득 찼으면 아직 스레드 시작이 아니다', () => {
        seedChats(Array.from({ length: 3 }, (_, i) => chat({ id: `c${i}`, chatNo: i + 1, ownerId: 'u1' })));

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 3 }));

        expect(result.current.isThreadStartLoaded).toBe(false);
    });

    it('loadMore가 빈 결과를 주면 스레드 시작으로 확정된다', async () => {
        seedChats(Array.from({ length: 3 }, (_, i) => chat({ id: `c${i}`, chatNo: i + 1, ownerId: 'u1' })));
        chatRefreshList.mockResolvedValue({ fetchedCount: 0, cursorNo: 1 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 3 }));
        await act(async () => {
            await result.current.loadMore();
        });

        await waitFor(() => expect(result.current.isThreadStartLoaded).toBe(true));
    });

    it('loadMore: 순서가 섞여 있어도 가장 작은 chatNo를 cursor로 넘긴다', async () => {
        seedChats([
            chat({ id: 'a', chatNo: 5, ownerId: 'u1', createdAtMs: 500 }),
            chat({ id: 'b', chatNo: 3, ownerId: 'u1', createdAtMs: 300 }),
            chat({ id: 'c', chatNo: 8, ownerId: 'u1', createdAtMs: 800 }),
        ]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 2, cursorNo: 3 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(async () => {
            await result.current.loadMore();
        });

        expect(chatRefreshList).toHaveBeenCalledWith(
            { channelId: 'c1', cursorNo: 3, limit: 50 },
            { cursorIsRow: true }
        );
    });
});

describe('useChatFeed — older pages', () => {
    const lastObserveLimit = () => chatObserveList.mock.calls[chatObserveList.mock.calls.length - 1][0].limit;

    const deferred = <T>() => {
        let resolve!: (value: T) => void;
        let reject!: (reason: unknown) => void;
        const promise = new Promise<T>((res, rej) => {
            resolve = res;
            reject = rej;
        });
        return { promise, resolve, reject };
    };

    const holdLaterReads = (initial: DomainChat[]) => {
        const reads: Array<{ limit: number; emit: (list: DomainChat[]) => void }> = [];
        chatObserveList.mockImplementation((query, cb) => {
            reads.push({ limit: query.limit, emit: list => cb({ list }) });
            if (reads.length === 1) cb({ list: initial });
            return () => undefined;
        });
        return reads;
    };

    afterEach(() => {
        jest.useRealTimers();
    });

    it('stays loading until the widened window has been read back', async () => {
        const reads = holdLaterReads([chat({ id: 'a', chatNo: 100, ownerId: 'u1' })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 50, cursorNo: 50, latestNo: 99 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });

        expect(lastObserveLimit()).toBe(150);
        expect(result.current.isLoadingMore).toBe(true);

        act(() => reads[reads.length - 1].emit([chat({ id: 'z', chatNo: 50, ownerId: 'u1' })]));
        expect(result.current.isLoadingMore).toBe(false);
    });

    it('sends one request when two callers ask in the same frame', async () => {
        seedChats([chat({ id: 'a', chatNo: 5, ownerId: 'u1' })]);
        const page = deferred<{ fetchedCount: number }>();
        chatRefreshList.mockReturnValue(page.promise);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        act(() => {
            void result.current.loadMore();
            void result.current.loadMore();
        });

        expect(chatRefreshList).toHaveBeenCalledTimes(1);
        await act(async () => page.resolve({ fetchedCount: 0 }));
    });

    it('keeps the room up when a page fails, and asks again once the wait is over', async () => {
        jest.useFakeTimers();
        seedChats([chat({ id: 'a', chatNo: 5, ownerId: 'u1' })]);
        chatRefreshList.mockRejectedValueOnce(new Error('socket closed')).mockResolvedValue({ fetchedCount: 0 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });

        expect(result.current).not.toHaveProperty('isError');
        expect(result.current.isLoadingMore).toBe(false);
        expect(result.current.hasMore).toBe(true);

        await act(async () => {
            await result.current.loadMore();
        });
        expect(chatRefreshList).toHaveBeenCalledTimes(1);

        const beforeWait = result.current.loadMore;
        act(() => {
            jest.advanceTimersByTime(2000);
        });
        expect(result.current.loadMore).not.toBe(beforeWait);

        await act(async () => {
            await result.current.loadMore();
        });
        expect(chatRefreshList).toHaveBeenCalledTimes(2);
    });

    it('waits for the socket to verify before asking for a page', async () => {
        socketVerified(false);
        seedChats([chat({ id: 'a', chatNo: 5, ownerId: 'u1' })]);

        const { result, rerender } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });
        expect(chatRefreshList).not.toHaveBeenCalled();

        socketVerified(true);
        rerender();
        await act(async () => {
            await result.current.loadMore();
        });
        expect(chatRefreshList).toHaveBeenCalledWith(
            { channelId: 'c1', cursorNo: 5, limit: 50 },
            { cursorIsRow: true }
        );
    });

    it('widens the window by the rows that came back, from the window as it stands', async () => {
        seedChats([chat({ id: 'newest', chatNo: 1000, ownerId: 'u1' })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 30, cursorNo: 970, latestNo: 999 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        act(() => {
            result.current.loadUntil(500);
        });
        await waitFor(() => expect(lastObserveLimit()).toBe(520));

        await act(async () => {
            await result.current.loadMore();
        });

        expect(lastObserveLimit()).toBe(550);
    });

    it('stops asking once the server reports the last page', async () => {
        seedChats([chat({ id: 'a', chatNo: 11, ownerId: 'u1' })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 10, cursorNo: 0, latestNo: 10 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });

        expect(lastObserveLimit()).toBe(110);
        expect(result.current.hasMore).toBe(false);
    });

    it('stops when a page brings nothing new into view', async () => {
        seedChats([chat({ id: 'a', chatNo: 60, ownerId: 'u1' })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 10, cursorNo: 50, latestNo: 59 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });
        await act(async () => {
            await result.current.loadMore();
        });

        expect(chatRefreshList).toHaveBeenCalledTimes(1);
        expect(result.current.hasMore).toBe(false);
    });

    it('does not ask for anything older once the first row I can see is in the window', async () => {
        seedChats([1, 2, 3].map(no => chat({ id: `r${no}`, chatNo: no, ownerId: 'u1' })));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });

        seedChats([8, 9, 10].map(no => chat({ id: `r${no}`, chatNo: no, ownerId: 'u1' })));
        const rejoined = renderHook(() => useChats({ channelId: 'c2', limit: 100, joinedNo: 7 }));
        await act(async () => {
            await rejoined.result.current.loadMore();
        });

        expect(chatRefreshList).not.toHaveBeenCalled();
        expect(result.current.hasMore).toBe(false);
        expect(rejoined.result.current.hasMore).toBe(false);
    });

    it('does not take an unsent message as the cursor', async () => {
        seedChats([
            chat({ id: 'pending', chatNo: 0, ownerId: 'me', isPending: true, createdAtMs: 900 }),
            chat({ id: 'a', chatNo: 7, ownerId: 'u1', createdAtMs: 100 }),
        ]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 0 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });

        expect(chatRefreshList).toHaveBeenCalledWith(
            { channelId: 'c1', cursorNo: 7, limit: 50 },
            { cursorIsRow: true }
        );
    });

    it('keeps the oldest row in view when new rows arrive after paging back', async () => {
        const rows = (from: number, to: number) =>
            Array.from({ length: to - from + 1 }, (_, i) =>
                chat({ id: `r${from + i}`, chatNo: from + i, ownerId: 'u1' })
            );
        const reads = holdLaterReads(rows(8, 10));
        chatRefreshList.mockResolvedValue({ fetchedCount: 3, cursorNo: 5, latestNo: 7 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 3 }));
        await act(async () => {
            await result.current.loadMore();
        });
        act(() => reads[reads.length - 1].emit(rows(5, 10)));
        expect(lastObserveLimit()).toBe(6);

        act(() => reads[reads.length - 1].emit(rows(7, 12)));

        expect(lastObserveLimit()).toBe(8);
    });

    it('lets the newest rows push the oldest out before any paging', () => {
        const reads = holdLaterReads([chat({ id: 'a', chatNo: 8, ownerId: 'u1' })]);

        renderHook(() => useChats({ channelId: 'c1', limit: 3 }));
        act(() => reads[0].emit([9, 10, 11].map(no => chat({ id: `r${no}`, chatNo: no, ownerId: 'u1' }))));

        expect(lastObserveLimit()).toBe(3);
    });

    const rowRange = (from: number, to: number) =>
        Array.from({ length: to - from + 1 }, (_, i) => chat({ id: `r${from + i}`, chatNo: from + i, ownerId: 'u1' }));

    it('ends paging on the last page only once its rows are on screen', async () => {
        const reads = holdLaterReads([chat({ id: 'a', chatNo: 11, ownerId: 'u1' })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 10, cursorNo: 0, latestNo: 10 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });

        expect(result.current.hasMore).toBe(true);

        act(() => reads[reads.length - 1].emit(rowRange(1, 11)));
        expect(result.current.hasMore).toBe(false);
        expect(result.current.isLoadingMore).toBe(false);
    });

    it('asks again for a page whose window never came back, instead of ending paging', async () => {
        jest.useFakeTimers();
        holdLaterReads([chat({ id: 'a', chatNo: 60, ownerId: 'u1' })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 10, cursorNo: 50, latestNo: 59 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });
        act(() => {
            jest.advanceTimersByTime(5000);
        });
        expect(result.current.isLoadingMore).toBe(false);

        await act(async () => {
            await result.current.loadMore();
        });
        expect(chatRefreshList).toHaveBeenCalledTimes(2);
        expect(result.current.hasMore).toBe(true);
    });

    it('holds the wait for a loadMore from before the failure, whose render never saw it', async () => {
        jest.useFakeTimers();
        seedChats([chat({ id: 'a', chatNo: 5, ownerId: 'u1' })]);
        chatRefreshList.mockRejectedValueOnce(new Error('socket closed')).mockResolvedValue({ fetchedCount: 0 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        const beforeFailure = result.current.loadMore;
        await act(async () => {
            await beforeFailure();
        });
        await act(async () => {
            await beforeFailure();
        });
        expect(chatRefreshList).toHaveBeenCalledTimes(1);

        act(() => {
            jest.advanceTimersByTime(2000);
        });
        await act(async () => {
            await result.current.loadMore();
        });
        expect(chatRefreshList).toHaveBeenCalledTimes(2);
    });

    it("sends a person's request at once, past a failed page's wait", async () => {
        seedChats([chat({ id: 'a', chatNo: 5, ownerId: 'u1' })]);
        chatRefreshList.mockRejectedValueOnce(new Error('socket closed')).mockResolvedValue({ fetchedCount: 0 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        await act(async () => {
            await result.current.loadMore();
        });
        await act(async () => {
            await result.current.loadMore({ immediate: true });
        });

        expect(chatRefreshList).toHaveBeenCalledTimes(2);
    });

    it('grows the jump axis after a jump, leaving the thread-start verdict alone', async () => {
        seedChats([chat({ id: 'newest', chatNo: 1000, ownerId: 'u1' })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 30, cursorNo: 970, latestNo: 999 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 1 }));
        expect(result.current.isThreadStartLoaded).toBe(false);
        act(() => {
            result.current.loadUntil(500);
        });
        await waitFor(() => expect(lastObserveLimit()).toBe(520));

        await act(async () => {
            await result.current.loadMore();
        });

        expect(lastObserveLimit()).toBe(550);
        expect(result.current.isThreadStartLoaded).toBe(false);
    });

    it('keeps the window bounded while the reader is at the bottom', async () => {
        const readingHistoryRef = { current: false };
        const reads = holdLaterReads(rowRange(8, 10));
        chatRefreshList.mockResolvedValue({ fetchedCount: 3, cursorNo: 5, latestNo: 7 });

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 3, readingHistoryRef }));
        await act(async () => {
            await result.current.loadMore();
        });
        act(() => reads[reads.length - 1].emit(rowRange(5, 10)));
        expect(lastObserveLimit()).toBe(6);

        act(() => reads[reads.length - 1].emit(rowRange(7, 12)));

        expect(lastObserveLimit()).toBe(6);
    });

    it('says whether a page can be sent right now', () => {
        socketVerified(false);
        seedChats([]);

        const { result, rerender } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        expect(result.current.canLoadMore).toBe(false);

        socketVerified(true);
        rerender();
        expect(result.current.canLoadMore).toBe(true);
    });

    it('drops a page that comes back after the channel changed', async () => {
        seedChats([chat({ id: 'a', chatNo: 5, ownerId: 'u1' })]);
        const page = deferred<{ fetchedCount: number; cursorNo: number }>();
        chatRefreshList.mockReturnValue(page.promise);

        const { result, rerender } = renderHook(({ channelId }) => useChats({ channelId, limit: 100 }), {
            initialProps: { channelId: 'c1' },
        });
        act(() => {
            void result.current.loadMore();
        });
        rerender({ channelId: 'c2' });
        await act(async () => page.resolve({ fetchedCount: 50, cursorNo: 1 }));

        expect(lastObserveLimit()).toBe(100);
        expect(result.current.isLoadingMore).toBe(false);
    });
});

describe('useChatFeed — loadUntil (점프용 캐시 윈도우 확장)', () => {
    const lastObserveLimit = () => chatObserveList.mock.calls[chatObserveList.mock.calls.length - 1][0].limit;

    it('캐시된 과거 메시지를 창 안으로 들이고, 서버를 부르지 않는다', async () => {
        seedChats([chat({ id: 'newest', chatNo: 1000, ownerId: 'u1', createdAtMs: 1000 })]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        let grew = false;
        act(() => {
            grew = result.current.loadUntil(500);
        });

        expect(grew).toBe(true);
        await waitFor(() => expect(lastObserveLimit()).toBe(1000 - 500 + 20));
        expect(chatRefreshList).not.toHaveBeenCalled();
    });

    it('창이 이미 그만큼 넓으면 확장하지 않는다 — 호출자는 서버 페이징으로 넘어간다', () => {
        seedChats([chat({ id: 'newest', chatNo: 120, ownerId: 'u1', createdAtMs: 1000 })]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        const before = lastObserveLimit();

        let grew = true;
        act(() => {
            grew = result.current.loadUntil(110);
        });

        expect(grew).toBe(false);
        expect(lastObserveLimit()).toBe(before);
    });

    it('keeps the wider window when two widenings land in one commit', async () => {
        seedChats([chat({ id: 'newest', chatNo: 1000, ownerId: 'u1', createdAtMs: 1000 })]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        act(() => {
            result.current.loadUntil(500);
            result.current.loadUntil(800);
        });

        await waitFor(() => expect(lastObserveLimit()).toBe(1000 - 500 + 20));
    });

    it('이미 보이는 메시지나 잘못된 번호에는 반응하지 않는다', () => {
        seedChats([chat({ id: 'newest', chatNo: 1000, ownerId: 'u1', createdAtMs: 1000 })]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        act(() => {
            expect(result.current.loadUntil(1000)).toBe(false);
            expect(result.current.loadUntil(0)).toBe(false);
        });
    });

    it('확장된 창이 "대화 시작 도달" 판정을 흔들지 않는다', async () => {
        seedChats([chat({ id: 'newest', chatNo: 1000, ownerId: 'u1', createdAtMs: 1000 })]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 1 }));
        const before = result.current.isThreadStartLoaded;

        act(() => {
            result.current.loadUntil(500);
        });

        await waitFor(() => expect(lastObserveLimit()).toBeGreaterThan(1));
        expect(result.current.isThreadStartLoaded).toBe(before);
    });
});

describe('useChatFeed — 재입장 이력 숨기기 (ADR-0067)', () => {
    it('joinedNo 이하의 캐시 행은 피드에서 빠진다', () => {
        seedChats([
            chat({ id: 'old', chatNo: 3, ownerId: 'u1', createdAtMs: 300 }),
            chat({ id: 'new', chatNo: 8, ownerId: 'u1', createdAtMs: 800 }),
        ]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100, joinedNo: 7 }));

        expect(result.current.messages.map(message => message.id)).toEqual(['new']);
    });

    it('전송 중인 낙관적 행(chatNo 0)은 joinedNo와 무관하게 남는다', () => {
        seedChats([
            chat({ id: 'old', chatNo: 3, ownerId: 'u1', createdAtMs: 300 }),
            chat({ id: 'pending', chatNo: 0, ownerId: 'me', createdAtMs: 900, isPending: true }),
        ]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100, joinedNo: 7 }));

        expect(result.current.messages.map(message => message.id)).toEqual(['pending']);
    });

    it('rawChats에서도 빠진다 — 재입장 유저에게 "대화의 시작"이 잘못 뜨지 않는다', () => {
        seedChats([
            chat({ id: 'first', chatNo: 1, ownerId: 'u1', createdAtMs: 100 }),
            chat({ id: 'new', chatNo: 8, ownerId: 'u1', createdAtMs: 800 }),
        ]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100, joinedNo: 7 }));

        expect(result.current.rawChats.map(row => row.id)).toEqual(['new']);
    });

    it('joinedNo가 없으면 (아직 join 행이 안 왔거나 서버가 안 준 경우) 아무것도 숨기지 않는다', () => {
        seedChats([
            chat({ id: 'old', chatNo: 3, ownerId: 'u1', createdAtMs: 300 }),
            chat({ id: 'new', chatNo: 8, ownerId: 'u1', createdAtMs: 800 }),
        ]);

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.messages.map(message => message.id)).toEqual(['old', 'new']);
    });
});

describe('useChatFeed — gaps in the cached history', () => {
    const rows = (...numbers: number[]) => numbers.map(chatNo => chat({ id: `c1:${chatNo}`, chatNo, ownerId: 'u1' }));
    const lastObserveLimit = () => chatObserveList.mock.calls[chatObserveList.mock.calls.length - 1][0].limit;

    it('reports a stretch between two cached rows that no page has answered for', () => {
        seedChats(rows(1, 2, 5, 40, 41));

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.gaps).toEqual([{ olderNo: 5, newerNo: 40, missing: 34 }]);
    });

    it('leaves out a small hole — most are deleted messages, and the re-check fills the rest', () => {
        seedChats(rows(1, 8));

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.gaps).toEqual([]);
    });

    it('leaves out a hole a page already answered for: those numbers were deleted', () => {
        coverage.add('c1', 6, 39);
        seedChats(rows(5, 40));

        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.gaps).toEqual([]);
    });

    it('closes a gap when a page answers for it, though the page brought no row (all deleted)', () => {
        seedChats(rows(5, 40));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        expect(result.current.gaps).toHaveLength(1);

        act(() => coverage.add('c1', 6, 39));

        expect(result.current.gaps).toEqual([]);
        expect(result.current.isFetched(20)).toBe(true);
    });

    it("does not read the previous channel's answered ranges as the next one's", () => {
        coverage.add('c1', 6, 39);
        seedChats(rows(5, 40));
        const answers: boolean[] = [];
        const { rerender } = renderHook(
            ({ channelId }) => {
                const chats = useChats({ channelId, limit: 100 });
                answers.push(chats.isFetched(20));
                return chats;
            },
            { initialProps: { channelId: 'c1' } }
        );
        expect(answers[answers.length - 1]).toBe(true);
        answers.length = 0;

        rerender({ channelId: 'c2' });

        expect(answers.length).toBeGreaterThan(0);
        expect(answers.every(answer => answer === false)).toBe(true);
    });

    it("subscribes again when the selected cloud changes, and does not read the previous cloud's ranges", () => {
        coverage.add('c1', 6, 39);
        seedChats(rows(5, 40));
        const observeFeedCoverage = jest.fn(
            (channelId: string, callback: (covered: Array<[number, number]>) => void): (() => void) =>
                observeFeedCoverage.mock.calls.length === 1 ? observeCoverage(channelId, callback) : () => undefined
        );
        (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
            chat: { observeList: chatObserveList, refreshList: chatRefreshList, observeFeedCoverage },
        });
        const answers: boolean[] = [];
        const { rerender } = renderHook(() => {
            const chats = useChats({ channelId: 'c1', limit: 100 });
            answers.push(chats.isFetched(20));
            return chats;
        });
        expect(answers[answers.length - 1]).toBe(true);
        answers.length = 0;

        (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedCloudId: 'cloud-b' });
        rerender();

        expect(observeFeedCoverage).toHaveBeenCalledTimes(2);
        expect(answers.length).toBeGreaterThan(0);
        expect(answers.every(answer => answer === false)).toBe(true);
    });

    it('subscribes again when the account in the cloud changes', () => {
        const observeFeedCoverage = jest.fn(observeCoverage);
        (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
            chat: { observeList: chatObserveList, refreshList: chatRefreshList, observeFeedCoverage },
        });
        seedChats(rows(5, 40));
        const { rerender } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        expect(observeFeedCoverage).toHaveBeenCalledTimes(1);

        (runtime.session.useUidInCloud as jest.Mock).mockReturnValue('someone-else');
        rerender();

        expect(observeFeedCoverage).toHaveBeenCalledTimes(2);
    });

    it("pages from nothing answered while the next channel's ranges have not arrived", async () => {
        coverage.add('c1', 1351, 1400);
        seedChats(rows(1401, 1402));
        const observeFeedCoverage = (channelId: string, callback: (covered: Array<[number, number]>) => void) =>
            channelId === 'c1' ? observeCoverage(channelId, callback) : () => undefined;
        (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
            chat: {
                observeList: chatObserveList,
                refreshList: chatRefreshList,
                cacheReadList: jest.fn().mockResolvedValue({ list: [chat({ id: 'c2:1400', chatNo: 1400 })] }),
                observeFeedCoverage,
            },
        });
        const { result, rerender } = renderHook(({ channelId }) => useChats({ channelId, limit: 100 }), {
            initialProps: { channelId: 'c1' },
        });

        rerender({ channelId: 'c2' });
        await act(() => result.current.loadMore());

        expect(chatRefreshList).toHaveBeenCalledWith(
            { channelId: 'c2', cursorNo: 1401, limit: 50 },
            { cursorIsRow: true }
        );
    });

    it('fills from the newer side with the page just below it, and from the older side just above', async () => {
        seedChats(rows(5, 200));
        chatRefreshList.mockResolvedValue({ fetchedCount: 0 });
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        const [gap] = result.current.gaps;

        await act(() => result.current.fillGap(gap, 'newer'));
        expect(chatRefreshList).toHaveBeenLastCalledWith(
            { channelId: 'c1', cursorNo: 200, limit: 50 },
            { markMissingHidden: true, cursorIsRow: true }
        );

        await act(() => result.current.fillGap(gap, 'older'));
        expect(chatRefreshList).toHaveBeenLastCalledWith(
            { channelId: 'c1', cursorNo: 56, limit: 50 },
            { markMissingHidden: true, cursorIsRow: false }
        );
    });

    it('widens the window by the rows a fill added, so the older run is not pushed out', async () => {
        seedChats(rows(5, 200));
        chatRefreshList.mockResolvedValue({ fetchedCount: 50 });
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.fillGap(result.current.gaps[0], 'newer'));

        await waitFor(() => expect(lastObserveLimit()).toBe(150));
    });

    it('marks a gap failed when its page fails, and clears it when the next one lands', async () => {
        seedChats(rows(5, 200));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        const [gap] = result.current.gaps;

        chatRefreshList.mockRejectedValueOnce(new Error('socket closed'));
        await act(() => result.current.fillGap(gap, 'newer'));
        expect(result.current.gapStatus.get('5-200')).toBe('failed');

        await act(() => result.current.fillGap(gap, 'newer'));
        expect(result.current.gapStatus.get('5-200')).toBeUndefined();
    });

    it('sends nothing before the socket can carry it', async () => {
        socketVerified(false);
        seedChats(rows(5, 200));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.fillGap(result.current.gaps[0], 'newer'));

        expect(chatRefreshList).not.toHaveBeenCalled();
        expect(result.current.gapStatus.size).toBe(0);
    });

    describe('re-checking old cached rows', () => {
        it('asks once for the 50-number block holding the row being read', async () => {
            seedChats(rows(70, 75, 80));
            const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

            await act(async () => result.current.revalidateAround(75));

            expect(chatRefreshList).toHaveBeenCalledWith(
                { channelId: 'c1', cursorNo: 101, limit: 50 },
                { markMissingHidden: true, cursorIsRow: false }
            );
        });

        it('leaves a row written this run alone — the catch-up or a page brought it, so it is current', async () => {
            const fresh = { lastSyncedAt: Date.now(), expiresAt: Date.now() + 60_000 };
            seedChats(rows(70, 80).concat(chat({ id: 'c1:75', chatNo: 75, ownerId: 'u1', __cacheMeta: fresh })));
            const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

            await act(async () => result.current.revalidateAround(75));

            expect(chatRefreshList).not.toHaveBeenCalled();
        });

        it('counts the run from the page start, not from when the chat code loaded', async () => {
            const fresh = { lastSyncedAt: performance.timeOrigin + 1, expiresAt: Date.now() + 60_000 };
            seedChats(rows(70, 80).concat(chat({ id: 'c1:75', chatNo: 75, ownerId: 'u1', __cacheMeta: fresh })));
            const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

            await act(async () => result.current.revalidateAround(75));

            expect(chatRefreshList).not.toHaveBeenCalled();
        });

        it('leaves a block a page already answered for alone', async () => {
            coverage.add('c1', 51, 100);
            seedChats(rows(70, 75, 80));
            const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

            await act(async () => result.current.revalidateAround(75));

            expect(chatRefreshList).not.toHaveBeenCalled();
        });

        it('does not resend a failed re-check on every scroll event', async () => {
            seedChats(rows(70, 75, 80));
            chatRefreshList.mockRejectedValue(new Error('socket closed'));
            const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

            await act(async () => result.current.revalidateAround(75));
            await act(async () => result.current.revalidateAround(76));

            expect(chatRefreshList).toHaveBeenCalledTimes(1);
        });
    });

    describe('an older page this run already fetched', () => {
        it('grows the window over the cached rows instead of asking the server again', async () => {
            coverage.add('c1', 1351, 1400);
            seedChats(rows(1401, 1402));
            const cacheReadList = jest.fn().mockResolvedValue({ list: [chat({ id: 'c1:1400', chatNo: 1400 })] });
            (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
                chat: {
                    observeList: chatObserveList,
                    refreshList: chatRefreshList,
                    cacheReadList,
                    observeFeedCoverage: observeCoverage,
                },
            });
            const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

            await act(() => result.current.loadMore());

            expect(chatRefreshList).not.toHaveBeenCalled();
            await waitFor(() => expect(lastObserveLimit()).toBe(150));
        });

        it('still asks the server when the cache holds nothing there (all of it deleted)', async () => {
            coverage.add('c1', 1351, 1400);
            seedChats(rows(1401, 1402));
            (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
                chat: {
                    observeList: chatObserveList,
                    refreshList: chatRefreshList,
                    cacheReadList: jest.fn().mockResolvedValue({ list: [chat({ id: 'c1:90', chatNo: 90 })] }),
                    observeFeedCoverage: observeCoverage,
                },
            });
            const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

            await act(() => result.current.loadMore());

            expect(chatRefreshList).toHaveBeenCalledWith(
                { channelId: 'c1', cursorNo: 1401, limit: 50 },
                { cursorIsRow: true }
            );
        });
    });

    it('asks next to what is still unanswered, so a page of deleted messages does not stall the gap', async () => {
        coverage.add('c1', 150, 199);
        seedChats(rows(5, 200));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.fillGap(result.current.gaps[0], 'newer'));

        expect(chatRefreshList).toHaveBeenLastCalledWith(
            { channelId: 'c1', cursorNo: 150, limit: 50 },
            { markMissingHidden: true, cursorIsRow: false }
        );
    });

    it('re-checks a block once per visit even when the answer cannot cover it (it reaches past the head)', async () => {
        seedChats(rows(70, 75, 80));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(async () => result.current.revalidateAround(75));
        await act(async () => result.current.revalidateAround(76));

        expect(chatRefreshList).toHaveBeenCalledTimes(1);
    });

    it('falls back to the server when the cache cannot be read for an already-answered page', async () => {
        coverage.add('c1', 1351, 1400);
        seedChats(rows(1401, 1402));
        (runtime.data.useRuntimeRepositories as jest.Mock).mockReturnValue({
            chat: {
                observeList: chatObserveList,
                refreshList: chatRefreshList,
                cacheReadList: jest.fn().mockRejectedValue(new Error('storage busy')),
                observeFeedCoverage: observeCoverage,
            },
        });
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.loadMore());

        expect(chatRefreshList).toHaveBeenCalledWith(
            { channelId: 'c1', cursorNo: 1401, limit: 50 },
            { cursorIsRow: true }
        );
    });

    it('fetches the page starting at a number, for a thread root in a gap', async () => {
        seedChats(rows(5, 900));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.fetchThrough(500));

        expect(chatRefreshList).toHaveBeenCalledWith(
            { channelId: 'c1', cursorNo: 550, limit: 50 },
            { markMissingHidden: true, cursorIsRow: false }
        );
    });

    it('tells whether a page has answered for a number', () => {
        coverage.add('c1', 10, 20);
        seedChats(rows(5));
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.isFetched(15)).toBe(true);
        expect(result.current.isFetched(25)).toBe(false);
    });
});

describe('useChatFeed — catching up to the channel record', () => {
    const lastHeadRefresh = () => (useChannelHeadRefresh as jest.Mock).mock.calls.at(-1)?.[0];

    it("hands the channel record's number and the cache's newest number to the head refresh", () => {
        seedChats([
            chat({ id: 'a', chatNo: 4, ownerId: 'u1', createdAtMs: 400 }),
            chat({ id: 'b', chatNo: 6, ownerId: 'u1', createdAtMs: 600 }),
        ]);

        renderHook(() => useChats({ channelId: 'c1', limit: 100, channelChatNo: 9 }));

        expect(lastHeadRefresh()).toEqual({ channelId: 'c1', channelChatNo: 9, cachedNewestNo: 6, isCacheRead: true });
    });

    it('counts rows the join window hides, since the cache holds them all the same', () => {
        seedChats([
            chat({ id: 'a', chatNo: 3, ownerId: 'u1', createdAtMs: 300 }),
            chat({ id: 'b', chatNo: 5, ownerId: 'u1', createdAtMs: 500 }),
        ]);

        renderHook(() => useChats({ channelId: 'c1', limit: 100, joinedNo: 7, channelChatNo: 5 }));

        expect(lastHeadRefresh()).toMatchObject({ cachedNewestNo: 5 });
    });

    it("does not report the previous room's window as read for the next room", () => {
        chatObserveList.mockImplementation((query: { channelId: string }, cb: (result: unknown) => void) => {
            if (query.channelId === 'c1') cb({ list: [chat({ id: 'a', chatNo: 4, ownerId: 'u1', createdAtMs: 400 })] });
            return () => undefined;
        });
        const { rerender } = renderHook(
            (props: { channelId: string }) => useChats({ channelId: props.channelId, limit: 100, channelChatNo: 9 }),
            { initialProps: { channelId: 'c1' } }
        );
        (useChannelHeadRefresh as jest.Mock).mockClear();

        rerender({ channelId: 'c2' });

        const forC2 = (useChannelHeadRefresh as jest.Mock).mock.calls
            .map(([params]) => params)
            .filter(p => p.channelId === 'c2');
        expect(forC2.length).toBeGreaterThan(0);
        expect(forC2.every(p => p.isCacheRead === false)).toBe(true);
    });

    it("never answers the next room with the previous room's rows, so nothing reads them as its own", () => {
        chatObserveList.mockImplementation((query: { channelId: string }, cb: (result: unknown) => void) => {
            if (query.channelId === 'c1') {
                cb({ list: [chat({ id: 'a', chatNo: 118, ownerId: 'u1', createdAtMs: 400 })] });
            }
            return () => undefined;
        });
        const renders: Array<{ channelId: string; newest: number | undefined; isLoading: boolean }> = [];
        const { rerender } = renderHook(
            (props: { channelId: string }) => {
                const value = useChats({ channelId: props.channelId, limit: 100 });
                renders.push({
                    channelId: props.channelId,
                    newest: value.messages.at(-1)?.chatNo,
                    isLoading: value.isLoading,
                });
                return value;
            },
            { initialProps: { channelId: 'c1' } }
        );
        expect(renders.at(-1)).toMatchObject({ channelId: 'c1', newest: 118 });
        renders.length = 0;

        rerender({ channelId: 'c2' });

        const forC2 = renders.filter(render => render.channelId === 'c2');
        expect(forC2.length).toBeGreaterThan(0);
        expect(forC2.every(render => render.newest === undefined && render.isLoading)).toBe(true);
    });

    it('reports the cache as unread until the first emission', () => {
        chatObserveList.mockImplementation(() => () => undefined);

        renderHook(() => useChats({ channelId: 'c1', limit: 100, channelChatNo: 5 }));

        expect(lastHeadRefresh()).toMatchObject({ cachedNewestNo: 0, isCacheRead: false });
    });
});

describe('useChatFeed — a room with nothing cached', () => {
    const useSync = runtime.sync.useChatSync as jest.Mock;
    const prime = (status: 'pending' | 'ready' | 'failed') => useSync.mockReturnValue({ prime: status, retryPrime });

    beforeEach(() => {
        jest.useFakeTimers();
        seedChats([]);
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it('keeps loading, not empty, while the first page is on its way', () => {
        prime('pending');
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        act(() => {
            jest.advanceTimersByTime(10_000);
        });

        expect(result.current.isLoading).toBe(true);
        expect(result.current.isEmpty).toBe(false);
        expect(result.current.loadFailed).toBe(false);
    });

    it('trusts the empty room once the first page is in and the list had time to read it back', () => {
        prime('pending');
        const { result, rerender } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        prime('ready');
        rerender();
        expect(result.current.isLoading).toBe(true);
        expect(result.current.isEmpty).toBe(false);

        act(() => {
            jest.advanceTimersByTime(600);
        });
        expect(result.current.isLoading).toBe(false);
        expect(result.current.isEmpty).toBe(true);
        expect(result.current.loadFailed).toBe(false);
    });

    it('reports a failed first page, neither loading nor empty, and hands the retry to the prime', () => {
        prime('failed');
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.isLoading).toBe(false);
        expect(result.current.isEmpty).toBe(false);
        expect(result.current.loadFailed).toBe(true);

        act(() => result.current.retryLoad());
        expect(retryPrime).toHaveBeenCalledTimes(1);
    });

    it('gives up waiting on a socket that never verifies', () => {
        prime('pending');
        socketVerified(false);
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        expect(result.current.isLoading).toBe(true);

        act(() => {
            jest.advanceTimersByTime(4000);
        });

        expect(result.current.isLoading).toBe(false);
        expect(result.current.loadFailed).toBe(true);
    });

    it('shows cached messages at once, whatever the prime says', () => {
        prime('failed');
        seedChats([chat({ id: 'a', chatNo: 1, ownerId: 'u1', stereo: 'user', createdAtMs: 100 })]);
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.isLoading).toBe(false);
        expect(result.current.loadFailed).toBe(false);
        expect(result.current.messages).toHaveLength(1);
    });

    it('reports the cache read as done at the first emission, for the room-open trace, while the feed still waits', () => {
        prime('pending');
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        expect(result.current.isCacheLoading).toBe(false);
        expect(result.current.isLoading).toBe(true);
    });

    it('treats rows cached before the join window as a read room, empty at once', () => {
        prime('pending');
        seedChats([chat({ id: 'old', chatNo: 3, ownerId: 'u1', stereo: 'user', createdAtMs: 100 })]);
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100, joinedNo: 7 }));

        expect(result.current.isLoading).toBe(false);
        expect(result.current.loadFailed).toBe(false);
        expect(result.current.isEmpty).toBe(true);
    });

    it('leaves the retry by itself once the socket verifies and the prime lands after the ceiling', () => {
        prime('pending');
        socketVerified(false);
        const { result, rerender } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        act(() => {
            jest.advanceTimersByTime(4000);
        });
        expect(result.current.loadFailed).toBe(true);

        socketVerified(true);
        prime('ready');
        rerender();
        expect(result.current.loadFailed).toBe(false);
        expect(result.current.isLoading).toBe(true);

        act(() => {
            jest.advanceTimersByTime(600);
        });
        expect(result.current.isEmpty).toBe(true);
    });

    it('does not carry a settled empty room over to the next room', () => {
        prime('ready');
        const { result, rerender } = renderHook(({ channelId }) => useChats({ channelId, limit: 100 }), {
            initialProps: { channelId: 'c1' },
        });
        act(() => {
            jest.advanceTimersByTime(600);
        });
        expect(result.current.isEmpty).toBe(true);

        rerender({ channelId: 'c2' });

        expect(result.current.isEmpty).toBe(false);
        expect(result.current.isLoading).toBe(true);
    });
});

describe('useChatFeed — what it asks the cache and which socket it waits on', () => {
    it('observes the room with the plain query by default, and with unsent rows when asked', () => {
        seedChats([]);
        renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));
        expect(chatObserveList).toHaveBeenLastCalledWith({ channelId: 'c1', limit: 100 }, expect.any(Function));

        renderHook(() => useChatFeed({ channelId: 'c1', limit: 100, includeUnsent: true }));
        expect(chatObserveList).toHaveBeenLastCalledWith(
            { channelId: 'c1', limit: 100, includeUnsent: true },
            expect.any(Function)
        );
    });

    it("waits on the prime's own cloud slot for a cold room, the relay when nothing is selected", () => {
        seedChats([]);
        renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));
        expect(useCloudVerified).toHaveBeenLastCalledWith('cloud-a');

        (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedCloudId: '' });
        renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));
        expect(useCloudVerified).toHaveBeenLastCalledWith('default');
    });

    it('gives up on a cold room when the active socket is verified but the cloud the prime waits on is not', () => {
        jest.useFakeTimers();
        seedChats([]);
        (runtime.sync.useChatSync as jest.Mock).mockReturnValue({ prime: 'pending', retryPrime: jest.fn() });
        (useRuntimeSocketState as jest.Mock).mockReturnValue({ isVerified: true });
        (useCloudVerified as jest.Mock).mockReturnValue(false);
        const { result } = renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));

        act(() => {
            jest.advanceTimersByTime(4000);
        });

        expect(result.current.loadFailed).toBe(true);
        expect(result.current.canLoadMore).toBe(true);
        jest.useRealTimers();
    });
});

describe('useChatFeed — the policies an app picks', () => {
    beforeEach(() => {
        socketVerified(true);
    });

    it('resolves false and keeps the failure until the next page lands', async () => {
        seedChats([chat({ id: 'a', chatNo: 60, createdAtMs: 600 })]);
        chatRefreshList.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ fetchedCount: 0 });
        const { result } = renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));

        let ok: boolean | undefined;
        await act(async () => {
            ok = await result.current.loadMore({ immediate: true });
        });
        expect(ok).toBe(false);
        expect(result.current.loadMoreFailed).toBe(true);

        await act(async () => {
            ok = await result.current.loadMore({ immediate: true });
        });
        expect(ok).toBe(true);
        expect(result.current.loadMoreFailed).toBe(false);
    });

    it('logs the first of consecutive failed pages, and again after one that landed', async () => {
        const report = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
        const failure = new Error('network');
        const newest = chat({ id: 'a', chatNo: 60, createdAtMs: 600 });
        const older = chat({ id: 'b', chatNo: 55, createdAtMs: 550 });
        chatObserveList.mockImplementation((query, cb) => {
            cb({ list: query.limit > 100 ? [older, newest] : [newest] });
            return () => undefined;
        });
        chatRefreshList
            .mockRejectedValueOnce(failure)
            .mockRejectedValueOnce(failure)
            .mockResolvedValueOnce({ fetchedCount: 5, cursorNo: 10 })
            .mockRejectedValueOnce(failure);
        const { result } = renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));
        const page = () => act(async () => void (await result.current.loadMore({ immediate: true })));

        await page();
        await page();
        expect(report.mock.calls).toEqual([['chat.history_failed', expect.any(String), { error: failure }]]);

        await page();
        await page();
        expect(chatRefreshList).toHaveBeenCalledTimes(4);
        expect(report).toHaveBeenCalledTimes(2);
        report.mockRestore();
    });

    it('walks past pages of deleted messages from the channel head when asked, and remembers the floor', async () => {
        seedChats([]);
        chatRefreshList.mockImplementation(async (query: { cursorNo?: number }) =>
            (query.cursorNo ?? 0) > 50
                ? { fetchedCount: 0, cursorNo: (query.cursorNo ?? 0) - 50 }
                : { fetchedCount: 0, cursorNo: 0 }
        );
        const { result } = renderHook(() =>
            useChatFeed({ channelId: 'c1', limit: 100, pagePastEmpty: true, headChatNo: 149 })
        );

        await act(async () => {
            await result.current.loadMore({ immediate: true });
        });

        const cursors = chatRefreshList.mock.calls.map(([query]) => (query as { cursorNo?: number }).cursorNo);
        expect(cursors).toEqual([150, 100, 50]);
        expect(result.current.hasMore).toBe(false);
    });

    it('stops at the first empty page by default', async () => {
        seedChats([chat({ id: 'a', chatNo: 60, createdAtMs: 600 })]);
        chatRefreshList.mockResolvedValue({ fetchedCount: 0, cursorNo: 10 });
        const { result } = renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));

        await act(async () => {
            await result.current.loadMore({ immediate: true });
        });

        expect(chatRefreshList).toHaveBeenCalledTimes(1);
        expect(result.current.hasMore).toBe(false);
    });

    it('subscribes to the cache again when the cloud changes under the same channel id', () => {
        seedChats([]);
        const { rerender } = renderHook(() => useChatFeed({ channelId: 'c1', limit: 100 }));
        const subscriptions = chatObserveList.mock.calls.length;

        (runtime.session.useSessionSelection as jest.Mock).mockReturnValue({ selectedCloudId: 'cloud-b' });
        rerender();

        expect(chatObserveList.mock.calls.length).toBeGreaterThan(subscriptions);
    });
});

describe('useChatFeed — a range the server answers in several pages', () => {
    const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

    const liveRoom = ({
        cached,
        head,
        rowsPerPage = Infinity,
        deleted = [],
    }: {
        cached: number[];
        head: number;
        rowsPerPage?: number;
        deleted?: number[];
    }) => {
        const held = new Set(cached);
        const windows = new Set<() => void>();
        const row = (chatNo: number) => chat({ id: `c1:${chatNo}`, chatNo, ownerId: 'u1' });
        chatObserveList.mockImplementation((query: { limit: number }, cb: (result: unknown) => void) => {
            const emit = () =>
                cb({
                    list: [...held]
                        .sort((a, b) => a - b)
                        .slice(-query.limit)
                        .map(row),
                });
            windows.add(emit);
            emit();
            return () => windows.delete(emit);
        });
        const requests: Array<[number | undefined, number]> = [];
        const failures = new Set<number>();
        chatRefreshList.mockImplementation(
            async ({ channelId, cursorNo, limit }: { channelId: string; cursorNo?: number; limit: number }) => {
                requests.push([cursorNo, limit]);
                if (failures.has(requests.length)) throw new Error('socket closed');
                const top = Math.min(cursorNo ?? head + 1, head + 1);
                const counted = numbers(Math.max(1, top - limit), top - 1).reverse();
                const alive = counted.filter(no => !deleted.includes(no));
                const list = alive.slice(0, rowsPerPage);
                const isCut = list.length < alive.length;
                const oldest = (isCut ? list : counted)[(isCut ? list : counted).length - 1] ?? 0;
                list.forEach(no => held.add(no));
                act(() => {
                    if (oldest > 0) coverage.add(channelId, oldest, top - 1);
                    windows.forEach(emit => emit());
                });
                return {
                    fetchedCount: list.length,
                    latestNo: list[0] ?? 0,
                    cursorNo: oldest <= 1 ? 0 : oldest,
                };
            }
        );
        return { requests, held, failures };
    };

    const shown = (messages: DomainChat[]) => messages.map(message => message.chatNo);

    it('fills the 50 numbers of a gap in one press, however many pages they come in', async () => {
        const room = liveRoom({ cached: [100, 200], head: 200, rowsPerPage: 20 });
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.fillGap(result.current.gaps[0], 'newer'));

        expect(room.requests).toEqual([
            [200, 50],
            [180, 30],
            [160, 10],
        ]);
        expect(shown(result.current.messages)).toEqual([100, ...numbers(150, 200)]);
    });

    it('asks once when the server answers the whole range', async () => {
        const room = liveRoom({ cached: [100, 200], head: 200 });
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.fillGap(result.current.gaps[0], 'newer'));

        expect(room.requests).toEqual([[200, 50]]);
    });

    it('brings a thread root the first page did not reach', async () => {
        const room = liveRoom({ cached: [5, 900], head: 900, rowsPerPage: 20 });
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(async () => {
            await result.current.fetchThrough(500);
        });

        expect(room.held.has(500)).toBe(true);
        expect(result.current.isFetched(500)).toBe(true);
    });

    it('shows what an interrupted range left open, small as it is, until it arrives', async () => {
        const room = liveRoom({ cached: [154, 200], head: 200, rowsPerPage: 20 });
        room.failures.add(3);
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(() => result.current.fillGap(result.current.gaps[0], 'newer'));
        expect(result.current.gaps).toEqual([{ olderNo: 154, newerNo: 160, missing: 5 }]);
        expect(result.current.gapStatus.get('154-160')).toBe('failed');

        await act(() => result.current.fillGap(result.current.gaps[0], 'newer'));
        expect(result.current.gaps).toEqual([]);
        expect(shown(result.current.messages)).toEqual(numbers(110, 200));
    });

    it('does not call a block re-checked when only part of it arrived', async () => {
        const room = liveRoom({ cached: [70, 75, 80], head: 200, rowsPerPage: 20 });
        room.failures.add(2);
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));

        await act(async () => result.current.revalidateAround(75));
        expect(room.requests).toEqual([
            [101, 50],
            [81, 30],
        ]);
        await act(async () => result.current.revalidateAround(75));
        expect(room.requests).toHaveLength(2);

        jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
        await act(async () => result.current.revalidateAround(75));
        jest.restoreAllMocks();
        expect(result.current.isFetched(51)).toBe(true);
    });

    it('stops between pages once the room changes, and remembers what that room is missing', async () => {
        const room = liveRoom({ cached: [154, 200], head: 200, rowsPerPage: 40 });
        const { result, rerender } = renderHook(({ channelId }) => useChats({ channelId, limit: 100 }), {
            initialProps: { channelId: 'c1' },
        });

        let filling: Promise<void> | undefined;
        act(() => {
            filling = result.current.fillGap(result.current.gaps[0], 'newer');
        });
        rerender({ channelId: 'c2' });
        await act(async () => filling);
        expect(room.requests).toEqual([[200, 50]]);

        rerender({ channelId: 'c1' });
        expect(result.current.gaps).toEqual([{ olderNo: 154, newerNo: 160, missing: 5 }]);
    });

    it('keeps a gap loading, and sends nothing twice, when its divider asks again between two pages', async () => {
        const room = liveRoom({ cached: [100, 200], head: 200, rowsPerPage: 20 });
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 100 }));
        const answer = chatRefreshList.getMockImplementation() as (query: unknown) => Promise<unknown>;
        const held: Array<() => void> = [];
        chatRefreshList.mockImplementation(async query => {
            await new Promise<void>(resolve => held.push(resolve));
            return answer(query);
        });
        const answerNext = () => act(async () => held.shift()?.());
        const askAgain = () => act(async () => void result.current.fillGap(result.current.gaps[0], 'newer'));

        await askAgain();
        for (const newerNo of [200, 180, 160]) {
            expect(result.current.gaps).toEqual([expect.objectContaining({ olderNo: 100, newerNo })]);
            if (newerNo > 160) await answerNext();
            expect([...result.current.gapStatus.values()]).toEqual(['loading']);
            await askAgain();
        }
        await answerNext();

        expect(held).toEqual([]);
        expect(room.requests).toEqual([
            [200, 50],
            [180, 30],
            [160, 10],
        ]);
        expect(result.current.gapStatus.size).toBe(0);
    });

    it('widens the window by what landed above the point where a fill broke off', async () => {
        const room = liveRoom({ cached: [...numbers(1, 10), 150, 151, 152, 200], head: 200, rowsPerPage: 2 });
        room.failures.add(2);
        const { result } = renderHook(() => useChats({ channelId: 'c1', limit: 14 }));

        await act(() => result.current.fillGap(result.current.gaps[1], 'newer'));

        expect(shown(result.current.messages)).toEqual([...numbers(1, 10), 150, 151, 152, 198, 199, 200]);
    });

    it('asks for a hole once when two screens show the room', async () => {
        const room = liveRoom({ cached: [...numbers(1, 60), ...numbers(76, 95)], head: 95 });
        renderHook(() => [
            useChats({ channelId: 'c1', limit: 100, fillHoles: true }),
            useChats({ channelId: 'c1', limit: 50, fillHoles: true }),
        ]);
        await act(async () => undefined);

        expect(room.requests).toEqual([[76, 50]]);
    });

    it('spends one request budget on a room, not one per screen', async () => {
        const room = liveRoom({
            cached: [...numbers(1, 60), ...numbers(9_981, 10_000)],
            head: 10_000,
            deleted: numbers(61, 9_980),
        });
        renderHook(() => [
            useChats({ channelId: 'c1', limit: 100, fillHoles: true }),
            useChats({ channelId: 'c1', limit: 50, fillHoles: true }),
        ]);
        await act(async () => new Promise(resolve => setTimeout(resolve, 20)));

        expect(room.requests).toHaveLength(50);
    });

    it('goes on below what an earlier visit already had answered', async () => {
        const room = liveRoom({
            cached: [...numbers(1, 60), ...numbers(9_981, 10_000)],
            head: 10_000,
            deleted: numbers(61, 9_980),
        });
        const visit = () => renderHook(() => useChats({ channelId: 'c1', limit: 100, fillHoles: true }));
        const first = visit();
        await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
        first.unmount();
        expect(room.requests).toHaveLength(50);

        visit();
        await act(async () => new Promise(resolve => setTimeout(resolve, 20)));
        expect(room.requests[50]).toEqual([7_481, 50]);
    });

    it('stops a hole walk when the room is left', async () => {
        const room = liveRoom({
            cached: [...numbers(1, 60), ...numbers(9_981, 10_000)],
            head: 10_000,
            deleted: numbers(61, 9_980),
        });
        const { unmount } = renderHook(() => useChats({ channelId: 'c1', limit: 100, fillHoles: true }));
        expect(room.requests).toHaveLength(1);
        unmount();
        await act(async () => new Promise(resolve => setTimeout(resolve, 20)));

        expect(room.requests).toHaveLength(1);
    });
});
