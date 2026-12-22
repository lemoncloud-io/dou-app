import type { CacheChatView } from './views';

export type CacheType = 'channel' | 'chat' | 'user' | 'join' | 'site' | 'invitecloud' | 'profile' | 'meta' | 'invite';

export type CacheDomainVersions = Partial<Record<CacheType, number>>;

export type CacheTtlMeta = {
    lastSyncedAt: number;
    expiresAt: number;
};

export type CacheViewBase = {
    __cacheMeta?: CacheTtlMeta;
};

export type ChatMediaKind = 'image' | 'video' | 'file' | 'audio' | 'link';

export interface ChatMediaEntry {
    kind: ChatMediaKind;
    idx: number;
    ref: string;
}

export type ChatMediaCounts = Record<ChatMediaKind, number>;

export interface ChatMediaCacheItem extends ChatMediaEntry {
    chatId: string;
    chatNo: number;
    chat: CacheChatView;
}

export interface ChatMediaPage {
    items: ChatMediaCacheItem[];
    nextCursorNo: number | null;
}

export interface ChatMediaFillItem {
    chatId: string;
    channelId: string;
    chatNo: number;
    entries: ChatMediaEntry[];
}

export interface LastChatItem {
    channelId: string;
    lastNo: number;
    item: CacheChatView | null;
    activityItem?: CacheChatView | null;
}
