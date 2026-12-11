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

export interface RoomSearchStep extends RoomSearchHit {
    landingNo: number;
    rootNo?: number;
}

export interface RoomSearchHits {
    all: RoomSearchHit[];
    steps: RoomSearchStep[];
}

export const threadRootNoOf = (parentId: string | undefined): number | undefined => {
    if (!parentId) return undefined;
    const rootNo = Number(parentId.includes(':') ? parentId.split(':').pop() : parentId);
    return Number.isInteger(rootNo) && rootNo > 0 ? rootNo : undefined;
};

const toStep = (hit: RoomSearchHit, joinedNo: number | undefined): RoomSearchStep | null => {
    if (hit.chatNo <= 0) return null;
    if (!hit.parentId) return { ...hit, landingNo: hit.chatNo };
    const rootNo = threadRootNoOf(hit.parentId);
    if (rootNo === undefined || !isInJoinWindow({ chatNo: rootNo }, joinedNo)) return null;
    return { ...hit, landingNo: rootNo, rootNo };
};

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

    const steps = all
        .map(hit => toStep(hit, joinedNo))
        .filter((step): step is RoomSearchStep => step !== null)
        .sort((a, b) => b.chatNo - a.chatNo);

    return { all, steps };
};
