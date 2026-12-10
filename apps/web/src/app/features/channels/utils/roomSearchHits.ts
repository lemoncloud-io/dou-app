import { isInJoinWindow } from '@chatic/runtime-react';
import type { CacheChatView } from '@chatic/bridge-messages';

import { messageSearchText } from './messagePlainText';

export interface RoomSearchHit {
    id: string;
    channelId: string;
    chatNo: number;
    parentId?: string;
    content: string;
    ownerId?: string;
    createdAt?: number;
}

export interface RoomSearchHits {
    all: RoomSearchHit[];
    steps: RoomSearchHit[];
}

const newestFirst = (a: RoomSearchHit, b: RoomSearchHit) =>
    (b.createdAt ?? 0) - (a.createdAt ?? 0) || b.chatNo - a.chatNo;

export const roomSearchHits = (
    messages: CacheChatView[],
    channelId: string,
    joinedNo: number | undefined
): RoomSearchHits => {
    const all = messages
        .filter(chat => chat.channelId === channelId && isInJoinWindow(chat, joinedNo))
        .map<RoomSearchHit>(chat => ({
            id: chat.id,
            channelId: chat.channelId,
            chatNo: chat.chatNo,
            parentId: chat.parentId || undefined,
            content: messageSearchText(chat.content),
            ownerId: chat.ownerId || undefined,
            createdAt: chat.createdAtMs,
        }))
        .sort(newestFirst);

    const steps = all.filter(hit => !hit.parentId && hit.chatNo > 0).sort((a, b) => b.chatNo - a.chatNo);

    return { all, steps };
};
