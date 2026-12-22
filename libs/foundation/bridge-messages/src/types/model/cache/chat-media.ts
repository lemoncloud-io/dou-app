import type { CacheBasePayload } from './base-payload';
import type { ChatMediaCacheItem, ChatMediaCounts, ChatMediaFillItem, ChatMediaKind } from '@chatic/ports';

export type { ChatMediaCacheItem, ChatMediaFillItem, ChatMediaPage } from '@chatic/ports';

export type FetchChatMediaCacheDataPayload = CacheBasePayload<'chat'> & {
    channelId: string;
    kind: ChatMediaKind;
    cursorNo?: number;
    limit: number;
};

export type OnFetchChatMediaCacheDataPayload = CacheBasePayload<'chat'> & {
    channelId: string;
    kind: ChatMediaKind;
    items: ChatMediaCacheItem[] | null;
    nextCursorNo: number | null;
};

export type CountChatMediaCacheDataPayload = CacheBasePayload<'chat'> & {
    channelId: string;
};

export type OnCountChatMediaCacheDataPayload = CacheBasePayload<'chat'> & {
    channelId: string;
    counts: ChatMediaCounts | null;
};

export type SaveChatMediaCacheDataPayload = CacheBasePayload<'chat'> & {
    items: ChatMediaFillItem[];
    version: number;
};

export type OnSaveChatMediaCacheDataPayload = CacheBasePayload<'chat'> & {
    success: boolean;
};
