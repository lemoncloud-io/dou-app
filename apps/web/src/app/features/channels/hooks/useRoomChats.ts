import { useEffect, useMemo, useState } from 'react';

import { runtime, isFeedVisible, isOwnSystemChat, type DomainChat, type DomainUser } from '@chatic/runtime-react';

import type { ClientChatView } from '../types';
import { useChannelHeadRefresh } from './useChannelHeadRefresh';
import { useForegroundChatRefresh } from './useForegroundChatRefresh';

export const chatGapKey = runtime.data.chatGapKey;
export type ChatGap = runtime.data.ChatGap;
export type ChatGapSide = runtime.data.ChatGapSide;
export type LoadMoreOptions = runtime.data.LoadMoreOptions;

interface UseChatsParams extends runtime.data.ChatFeedParams {
    channelChatNo?: number;
}

const nameOf = (chat: DomainChat, userMap: Map<string, DomainUser>): string =>
    userMap.get(chat.ownerId ?? '')?.name ?? chat.owner$?.name ?? chat.ownerId ?? '';

const sortKey = (chat: DomainChat): number => (chat.chatNo && chat.chatNo > 0 ? chat.chatNo : Number.POSITIVE_INFINITY);

export const useChats = ({ channelChatNo, ...params }: UseChatsParams) => {
    const { channelId } = params;
    const { user: userRepository } = runtime.data.useRuntimeRepositories();
    const { userId } = runtime.session.useSessionIdentity();
    const myUid = userId ?? '';
    const { chats, cachedNewestNo, isCacheRead, ...feed } = runtime.data.useChatFeed(params);

    useForegroundChatRefresh(channelId);
    useChannelHeadRefresh({ channelId, channelChatNo, cachedNewestNo, isCacheRead });

    const [users, setUsers] = useState<DomainUser[]>([]);
    // ratchet-allow useEffect -- observes the room's users for the names on its rows; the feed core does not name anyone
    useEffect(() => {
        if (!channelId) return;
        return userRepository.observeList({ channelId }, result => setUsers(result?.list ?? []));
    }, [userRepository, channelId]);

    const userMap = useMemo(() => {
        const map = new Map<string, DomainUser>();
        for (const user of users) if (user.id) map.set(user.id, user);
        return map;
    }, [users]);

    const messages = useMemo<ClientChatView[]>(
        () =>
            chats
                .filter(chat => !isOwnSystemChat(chat, myUid) && isFeedVisible(chat))
                .sort((a, b) => {
                    const aNo = sortKey(a);
                    const bNo = sortKey(b);
                    if (aNo !== bNo) return aNo - bNo;
                    return (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0);
                })
                .map(chat => ({
                    ...chat,
                    isOwner: !!chat.ownerId && chat.ownerId === myUid,
                    isSystem: chat.stereo === 'system',
                    ownerName: nameOf(chat, userMap),
                    timestamp: new Date(chat.createdAtMs ?? chat.createdAt ?? 0),
                })),
        [chats, userMap, myUid]
    );

    return {
        ...feed,
        messages,
        rawChats: chats,
        isEmpty: !feed.isLoading && !feed.loadFailed && messages.length === 0,
    };
};
