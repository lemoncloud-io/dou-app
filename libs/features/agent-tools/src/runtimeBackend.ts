import type {
    AgentBackend,
    AgentCloud,
    AgentCoverageGap,
    AgentIncoming,
    AgentMember,
    AgentMessage,
    AgentRoom,
    AgentSearchQuery,
    AgentSearchResult,
    AgentSendOptions,
    AgentSubscribeOptions,
} from './backend';
import { RELAY_CLOUD_ID, walkFeed, type FeedWalkPage } from '@chatic/runtime';

export interface RuntimeChat {
    id: string;
    channelId: string;
    chatNo: number;
    ownerId?: string;
    owner$?: { id?: string | null; name?: string | null } | null;
    content?: string | null;
    stereo?: string | null;
    parentId?: string | null;
    subType?: string | null;
    mention$?: { userIds?: string[]; all?: boolean | number } | null;
    createdAtMs?: number;
}

export interface RuntimeChannel {
    id: string;
    name?: string | null;
    stereo?: string | null;
    memberIds?: string[] | null;
    chatNo?: number | null;
    unreadCount?: number | null;
    sid?: string | null;
    $join?: { userId?: string | null } | null;
}

export interface RuntimeMember {
    id: string;
    name?: string | null;
    nick?: string | null;
}

export interface RuntimeLastChat {
    channelId: string;
    lastNo: number;
    chat: RuntimeChat | null;
}

export interface RuntimeFeedPage extends FeedWalkPage {
    limit?: number;
}

export interface RuntimeRepositories {
    chat: {
        cacheRead(id: string): Promise<RuntimeChat | null>;
        cacheReadList(query: {
            channelId: string;
            limit?: number;
            cursorNo?: number;
        }): Promise<{ list: RuntimeChat[] } | null>;
        refreshList(
            query: { channelId: string; limit?: number; cursorNo?: number },
            options?: { cursorIsRow?: boolean }
        ): Promise<RuntimeFeedPage>;
        setReaction(payload: { chatId: string; emoji: string; action: 'on' | 'off' }): Promise<unknown>;
        observeLastList(channelIds: string[], callback: (result: RuntimeLastChat[]) => void): () => void;
    };
    channel: {
        fetchList(query: { page?: number; limit?: number }): Promise<{ list: RuntimeChannel[]; total?: number }>;
        syncChannels?(since: number): Promise<{ syncedAt: number }>;
        cacheReadList?(query: Record<string, never>): Promise<{ list: RuntimeChannel[] } | null>;
    };
    user: {
        refreshList(query: { channelId: string }): Promise<unknown>;
        cacheReadList(query: { channelId: string }): Promise<{ list: RuntimeMember[] } | null>;
    };
}

export interface RuntimeSurface {
    sync?: {
        registerSyncTarget(target: { type: 'chat'; id: string }, options?: { cid?: string }): () => void;
    };
    session: {
        getActiveServerContext(): { kind: string; cloudId?: string; siteId: string | null };
        getIdentityContext(): { userId: string | null };
    };
    data: {
        getCloudRepositories(cid: string): RuntimeRepositories;
        sendChatInCloud(
            cid: string,
            payload: {
                channelId: string;
                content: string;
                parentId?: string;
                mention?: { userIds?: string[] };
            }
        ): Promise<RuntimeChat>;
    };
}

const SEARCH_WINDOW = 500;
const SUBSCRIBE_RETRY_MS = 5000;
const ROOM_PAGE = 100;
const MAX_ROOM_PAGES = 50;
const ROOM_REFRESH_MS = 60_000;
const MAX_GAP = 50;

const toMessage = (chat: RuntimeChat): AgentMessage => ({
    id: chat.id,
    channelId: chat.channelId,
    chatNo: chat.chatNo,
    ownerId: chat.ownerId ?? '',
    ownerName: chat.owner$?.name ?? '',
    content: chat.content ?? '',
    stereo: chat.stereo ?? undefined,
    parentId: chat.parentId || null,
    subType: chat.subType ?? undefined,
    mention: { userIds: chat.mention$?.userIds ?? [], all: chat.mention$?.all === true || chat.mention$?.all === 1 },
    createdAt: chat.createdAtMs ?? 0,
});

const isMessage = (chat: RuntimeChat): boolean =>
    chat.subType !== 'reaction' && chat.subType !== 'edit' && chat.stereo !== 'system';

const authorOf = (chat: RuntimeChat): string => chat.owner$?.id ?? chat.ownerId ?? '';

const parentChatId = (channelId: string, parentId: string): string =>
    /^\d+$/.test(parentId) ? `${channelId}:${parentId}` : parentId;

const toRoom = (channel: RuntimeChannel): AgentRoom => ({
    id: channel.id,
    title: channel.name ?? '',
    stereo: channel.stereo ?? '',
    memberIds: channel.memberIds ?? [],
    chatNo: channel.chatNo ?? 0,
    unread: channel.unreadCount ?? 0,
});

type RuntimeChats = RuntimeRepositories['chat'];

interface Arrival {
    arrived: RuntimeChat[];
    gaps: AgentCoverageGap[];
}

const fetchFrom =
    (chat: RuntimeChats, channelId: string) =>
    (cursorNo: number | undefined, limit: number, isFollowUp: boolean): Promise<RuntimeFeedPage> => {
        const query = { channelId, limit, cursorNo };
        return isFollowUp ? chat.refreshList(query, { cursorIsRow: true }) : chat.refreshList(query);
    };

const newestFloor = (first: RuntimeFeedPage, limit: number): number => {
    const isWhole = first.limit === undefined || first.limit >= limit;
    return isWhole ? (first.cursorNo ?? 0) : first.latestNo - limit + 1;
};

export const runtimeBackend = (runtime: RuntimeSurface): AgentBackend => {
    const cloud = (): AgentCloud => {
        const server = runtime.session.getActiveServerContext();
        return {
            id: server.kind === 'cloud' && server.cloudId ? server.cloudId : RELAY_CLOUD_ID,
            me: runtime.session.getIdentityContext().userId ?? '',
        };
    };
    const repositories = (): RuntimeRepositories => runtime.data.getCloudRepositories(cloud().id);

    const joinedAs = new Map<string, string>();
    const asRoom = (channel: RuntimeChannel): AgentRoom => {
        if (channel.$join?.userId) joinedAs.set(channel.id, channel.$join.userId);
        return toRoom(channel);
    };

    const syncedAt = new Map<string, number>();
    type Channels = RuntimeRepositories['channel'];
    const syncedRooms = async (channel: Channels): Promise<AgentRoom[] | null> => {
        if (!channel.syncChannels || !channel.cacheReadList) return null;
        const cid = cloud().id;
        const result = await channel.syncChannels(syncedAt.get(cid) ?? 0);
        syncedAt.set(cid, result.syncedAt);
        const cached = await channel.cacheReadList({});
        const list = (cached?.list ?? []).filter(item => !!item.id);
        return list.length > 0 ? list.map(asRoom) : null;
    };

    const pagedRooms = async (channel: Channels): Promise<AgentRoom[]> => {
        const byId = new Map<string, AgentRoom>();
        for (let page = 0; page < MAX_ROOM_PAGES; page += 1) {
            const result = await channel.fetchList({ page, limit: ROOM_PAGE });
            result.list.forEach(item => byId.set(item.id, asRoom(item)));
            const total = typeof result.total === 'number' ? result.total : undefined;
            const seenAll = total !== undefined ? (page + 1) * ROOM_PAGE >= total : result.list.length < ROOM_PAGE;
            if (seenAll || result.list.length === 0) break;
        }
        return [...byId.values()];
    };

    const rooms = async (): Promise<AgentRoom[]> => {
        const channel = repositories().channel;
        return (await syncedRooms(channel).catch(() => null)) ?? pagedRooms(channel);
    };

    return {
        cloud,
        rooms,
        async messages(channelId, page) {
            const chat = repositories().chat;
            const { limit, before } = page;
            const { done } = await walkFeed({
                cursorNo: before,
                floorNo: first => Math.min(newestFloor(first, limit), (before ?? Infinity) - limit),
                limit,
                fetch: fetchFrom(chat, channelId),
            });
            if (!done) throw new Error('The room history could not be read to the end of the page. Try again.');
            const cached = await chat.cacheReadList({ channelId, limit, cursorNo: before });
            return (cached?.list ?? [])
                .filter(item => page.before === undefined || item.chatNo < page.before)
                .map(toMessage)
                .sort((a, b) => a.chatNo - b.chatNo)
                .slice(-page.limit);
        },
        async send(channelId: string, text: string, options: AgentSendOptions) {
            const sent = await runtime.data.sendChatInCloud(cloud().id, {
                channelId,
                content: text,
                ...(options.parentId ? { parentId: options.parentId } : {}),
                ...(options.mentionUserIds?.length ? { mention: { userIds: options.mentionUserIds } } : {}),
            });
            return toMessage(sent);
        },
        async react(_channelId, chatId, emoji, on) {
            await repositories().chat.setReaction({ chatId, emoji, action: on ? 'on' : 'off' });
        },
        async search(query: AgentSearchQuery): Promise<AgentSearchResult> {
            const needle = query.keyword.toLowerCase();
            const cached = await repositories().chat.cacheReadList({
                channelId: query.channelId,
                limit: SEARCH_WINDOW,
            });
            const hits = (cached?.list ?? [])
                .filter(chat => (chat.content ?? '').toLowerCase().includes(needle))
                .map(toMessage)
                .filter(
                    message =>
                        (query.since === undefined || message.createdAt >= query.since) &&
                        (query.until === undefined || message.createdAt <= query.until)
                )
                .slice(0, query.limit)
                .map(message => ({ message, source: 'local' as const }));
            return { hits, localOnly: true };
        },
        async members(channelId): Promise<AgentMember[]> {
            const room = (await rooms()).find(item => item.id === channelId);
            if (!room) return [];
            const user = repositories().user;
            await user.refreshList({ channelId });
            const roster = await user.cacheReadList({ channelId });
            const byId = new Map((roster?.list ?? []).map(member => [member.id, member]));
            return room.memberIds.map(userId => ({
                userId,
                name: byId.get(userId)?.name ?? byId.get(userId)?.nick ?? '',
                role: 'member',
                left: false,
            }));
        },
        subscribe(listener: (incoming: AgentIncoming) => void, options: AgentSubscribeOptions = {}) {
            let stopped = false;
            let stop: (() => void) | undefined;
            let retry: ReturnType<typeof setTimeout> | undefined;
            const seen = new Map<string, number>();
            const chains = new Map<string, Promise<void>>();
            const deliverOne = async (chat: RuntimeChat, direct: Set<string>, me: string): Promise<void> => {
                const mine = (userId: string): boolean =>
                    !!userId && (userId === me || userId === joinedAs.get(chat.channelId));
                const isOwn = mine(authorOf(chat));
                if ((isOwn && !options.includeOwn) || !isMessage(chat)) return;
                const parent = chat.parentId
                    ? await repositories()
                          .chat.cacheRead(parentChatId(chat.channelId, chat.parentId))
                          .catch(() => null)
                    : null;
                if (stopped) return;
                const message = toMessage(chat);
                listener({
                    message,
                    isDirect: direct.has(chat.channelId),
                    mentionsMe: message.mention.all || message.mention.userIds.some(mine),
                    repliesToMe: !!parent && mine(authorOf(parent)),
                    ...(isOwn ? { isOwn } : {}),
                });
            };
            const arrivedSince = async (entry: RuntimeLastChat, after: number): Promise<Arrival> => {
                const { channelId, lastNo } = entry;
                const floor = Math.max(after + 1, lastNo + 1 - MAX_GAP);
                const want = lastNo + 1 - floor;
                const latest =
                    entry.chat && entry.chat.chatNo >= floor && entry.chat.chatNo <= lastNo ? entry.chat : null;
                const read = async (chat: RuntimeChats): Promise<RuntimeChat[]> => {
                    const cached = await chat.cacheReadList({ channelId, limit: want, cursorNo: lastNo + 1 });
                    const found = (cached?.list ?? []).filter(item => item.chatNo >= floor && item.chatNo <= lastNo);
                    return latest && !found.some(item => item.id === latest.id) ? [...found, latest] : found;
                };
                const settle = (held: RuntimeChat[], walkedDownTo: number): Arrival => {
                    const numbers = new Set(held.map(item => item.chatNo));
                    let heldDownTo = lastNo + 1;
                    while (heldDownTo > floor && numbers.has(heldDownTo - 1)) heldDownTo -= 1;
                    const readDownTo = Math.min(walkedDownTo, heldDownTo);
                    const gaps: AgentCoverageGap[] = [];
                    if (floor > after + 1) gaps.push({ channelId, from: after + 1, to: floor - 1, reason: 'capped' });
                    if (readDownTo > floor) gaps.push({ channelId, from: floor, to: readDownTo - 1, reason: 'unread' });
                    const arrived = held.filter(item => item.chatNo >= readDownTo).sort((a, b) => a.chatNo - b.chatNo);
                    return { arrived, gaps };
                };
                const notWalked = lastNo + 1;
                try {
                    const chat = repositories().chat;
                    const found = await read(chat);
                    if (found.length >= want) return settle(found, floor);
                    const walk = await walkFeed({
                        cursorNo: lastNo + 1,
                        floorNo: floor,
                        limit: want,
                        fetch: fetchFrom(chat, channelId),
                    }).catch(() => null);
                    const walkedDownTo = walk ? (walk.done ? floor : Math.max(floor, walk.reachedNo)) : notWalked;
                    return settle(await read(chat), walkedDownTo);
                } catch {
                    return settle(latest ? [latest] : [], notWalked);
                }
            };
            const deliver = (entry: RuntimeLastChat, after: number, direct: Set<string>, me: string): void => {
                const previous = chains.get(entry.channelId) ?? Promise.resolve();
                const next = previous
                    .then(async () => {
                        const { arrived, gaps } = await arrivedSince(entry, after);
                        if (stopped) return;
                        gaps.forEach(gap => options.onGap?.(gap));
                        for (const chat of arrived) await deliverOne(chat, direct, me);
                    })
                    .catch(() => undefined);
                chains.set(entry.channelId, next);
            };
            let watched = '';
            const observe = (list: AgentRoom[]): void => {
                const key = list
                    .map(room => room.id)
                    .sort()
                    .join(',');
                if (key === watched) return;
                watched = key;
                stop?.();
                for (const room of list) {
                    if (!seen.has(room.id) && room.chatNo > 0) seen.set(room.id, room.chatNo);
                }
                const me = cloud().me;
                const cid = cloud().id;
                const synced = list.flatMap(room => {
                    try {
                        const sync = runtime.sync;
                        return sync ? [sync.registerSyncTarget({ type: 'chat', id: room.id }, { cid })] : [];
                    } catch {
                        return [];
                    }
                });
                const direct = new Set(list.filter(room => room.stereo === 'dm').map(room => room.id));
                const unobserve = repositories().chat.observeLastList(
                    list.map(room => room.id),
                    results => {
                        for (const entry of results) {
                            const previous = seen.get(entry.channelId);
                            seen.set(entry.channelId, Math.max(previous ?? 0, entry.lastNo));
                            if (previous === undefined || entry.lastNo <= previous) continue;
                            deliver(entry, previous, direct, me);
                        }
                    }
                );
                stop = () => {
                    unobserve();
                    synced.forEach(dispose => dispose());
                };
            };
            const start = (): void => {
                rooms()
                    .then(list => {
                        if (stopped) return;
                        observe(list);
                        retry = setTimeout(start, ROOM_REFRESH_MS);
                        (retry as { unref?: () => void }).unref?.();
                    })
                    .catch(() => {
                        if (!stopped) retry = setTimeout(start, SUBSCRIBE_RETRY_MS);
                    });
            };
            start();
            return () => {
                stopped = true;
                if (retry) clearTimeout(retry);
                stop?.();
            };
        },
    };
};
