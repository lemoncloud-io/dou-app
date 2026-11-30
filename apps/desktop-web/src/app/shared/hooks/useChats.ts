import { useCallback, useEffect, useMemo, useRef } from 'react';

import { logger } from '@chatic/bridges';
import { runtime } from '@chatic/runtime-react';

import { compareByChatNo } from '../utils/chatSort';

const PAGE_SIZE = 50;

const FIXED_WINDOW = { current: false } as const;

export const useChats = (channelId: string | null, latestChatNo?: number, options: { persist?: boolean } = {}) => {
    const { persist = true } = options;
    const { chat: chatRepository } = runtime.data.useRuntimeRepositories();
    const feed = runtime.data.useChatFeed({
        channelId: channelId ?? '',
        limit: PAGE_SIZE,
        includeUnsent: true,
        windowMemory: persist ? 'readWrite' : 'read',
        readingHistoryRef: FIXED_WINDOW,
        pagePastEmpty: true,
        headChatNo: latestChatNo,
    });
    const { chats, cachedNewestNo, isCacheRead, loadMore } = feed;

    const freshnessRef = useRef<{ id: string | null; no: number }>({ id: null, no: 0 });
    useEffect(() => {
        if (!channelId || !latestChatNo || !isCacheRead) return;
        if (latestChatNo <= cachedNewestNo) return;
        if (freshnessRef.current.id === channelId && freshnessRef.current.no >= latestChatNo) return;
        const target = { id: channelId, no: latestChatNo };
        freshnessRef.current = target;
        chatRepository.refreshList({ channelId, limit: PAGE_SIZE }).catch((error: unknown) => {
            if (freshnessRef.current === target) freshnessRef.current = { id: null, no: 0 };
            logger.warn('CHAT', '[useChats] freshness refresh failed; will retry on the next chance', {
                channelId,
                latestChatNo,
                error,
            });
        });
    }, [chatRepository, channelId, latestChatNo, cachedNewestNo, isCacheRead, chats]);

    const messages = useMemo(() => [...chats].sort(compareByChatNo), [chats]);

    const { canLoadMore } = feed;
    const loadOlder = useCallback(
        (): Promise<boolean> => (canLoadMore ? loadMore({ immediate: true }) : Promise.resolve(false)),
        [canLoadMore, loadMore]
    );

    const canPage = !!latestChatNo || chats.some(chat => !!chat.chatNo && chat.chatNo > 0);

    return {
        messages,
        isLoading: feed.isLoading,
        loadFailed: feed.loadFailed,
        retryLoad: feed.retryLoad,
        loadOlder,
        loadOlderFailed: feed.loadMoreFailed,
        hasMore: feed.hasMore && canPage,
        isLoadingOlder: feed.isLoadingMore,
    };
};
