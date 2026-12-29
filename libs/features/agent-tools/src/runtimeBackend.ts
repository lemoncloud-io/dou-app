import type {
    AgentBackend,
    AgentCloud,
    AgentCoverageGap,
    AgentImagesRequest,
    AgentImagesSent,
    AgentIncoming,
    AgentMember,
    AgentMessage,
    AgentReplay,
    AgentRoom,
    AgentSearchQuery,
    AgentSearchResult,
    AgentSendOptions,
    AgentScope,
    AgentSourceStatus,
    AgentSubscribeOptions,
} from './backend';
import { RELAY_CLOUD_ID, walkFeed, type FeedWalkPage } from '@chatic/runtime';
import { sendImageMessage, withCloudHold, type PutPort, type SendImagePorts } from '@chatic/runtime/api';

import { AgentToolError } from './errors';
import { isRoomOwner, type MemberJoin } from './roomPeople';
import { createRoomTitles, type NameRepositories } from './roomTitles';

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
    ownerId?: string | null;
    $join?: { userId?: string | null; nick?: string | null } | null;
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
    user: NameRepositories['user'] & {
        cacheReadList(query: { channelId: string }): Promise<{ list: RuntimeMember[] } | null>;
    };
    profile: NameRepositories['profile'];
    join: {
        cacheReadList(query: { channelId: string }): Promise<{ list: MemberJoin[] } | null>;
    };
}

export interface RuntimeImageChat {
    createPendingImageChat(input: {
        channelId: string;
        parentId?: string;
        localThumbUrls: string[];
        content?: string;
        mention?: { userIds?: string[] };
    }): Promise<string>;
    startUploads: SendImagePorts['start'];
    completeUploads: SendImagePorts['complete'];
    sendPendingImageChat(pendingId: string, input: { uploadIds: string[] }): Promise<RuntimeChat>;
    cacheDelete(id: string): Promise<void>;
}

export type RuntimeHold = <T>(cid: string, work: (chat: RuntimeImageChat) => Promise<T>) => Promise<T>;

export interface RuntimeBackendOptions {
    put?: PutPort;
    hold?: RuntimeHold;
}

export interface RuntimeSurface {
    sync?: {
        registerSyncTarget(target: { type: 'chat'; id: string }, options?: { cid?: string }): () => void;
    };
    session: {
        getActiveServerContext(): { kind: string; cloudId?: string; siteId: string | null };
        getIdentityContext(): { userId: string | null };
        getUidInCloud?(cloudId: string): string | null;
    };
    connection?: {
        getRuntimeSocketState(): { isConnected: boolean; isVerified: boolean };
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
const CHECK_MS = 1000;
const OPTIMISTIC_ROOM = 'optimistic-';
const MISSES_BEFORE_LEFT = 2;
const REPLAY_WAIT_MS = 10_000;

const sameScope = (one: AgentScope, other: AgentScope): boolean =>
    one.cloudId === other.cloudId && one.userId === other.userId;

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

const isSent = (chat: RuntimeChat): boolean => chat.chatNo > 0;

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

const uploadFailed = (): AgentToolError =>
    new AgentToolError(
        'upload_failed',
        'No image could be stored, so the message was not sent. You can send it again; if that fails too, stop and tell the person.'
    );

const sendUnknown = (): AgentToolError =>
    new AgentToolError(
        'send_unknown',
        'The images were stored, but the send failed or its answer was lost, so the message may have been sent. Check with messages_read before sending it again; it does not show attachments, so an image message without text reads as empty content.'
    );

const sendImagesThrough =
    (put: PutPort, hold: RuntimeHold) =>
    ({ cloudId, channelId, images, text, parentId, mentionUserIds }: AgentImagesRequest): Promise<AgentImagesSent> =>
        hold(cloudId, async chat => {
            const pendingId = await chat
                .createPendingImageChat({
                    channelId,
                    localThumbUrls: images.map(() => ''),
                    ...(parentId ? { parentId } : {}),
                    ...(text ? { content: text } : {}),
                    ...(mentionUserIds?.length ? { mention: { userIds: mentionUserIds } } : {}),
                })
                .catch(() => {
                    throw uploadFailed();
                });
            const sizes = new Map(images.map(image => [image.file, image]));
            let isSendCalled = false;
            let sent: RuntimeChat | undefined;
            const result = await sendImageMessage(
                images.map(image => image.file),
                {
                    prepare: async file => ({
                        original: {
                            file,
                            width: sizes.get(file)?.width ?? 0,
                            height: sizes.get(file)?.height ?? 0,
                        },
                        thumbnail: null,
                    }),
                    start: input => chat.startUploads(input),
                    complete: input => chat.completeUploads(input),
                    put,
                    send: async input => {
                        isSendCalled = true;
                        sent = await chat.sendPendingImageChat(pendingId, input);
                    },
                }
            );
            if (result.status === 'sent' && sent) {
                return { message: toMessage(sent), failedIndexes: result.failedIndexes };
            }
            await chat.cacheDelete(pendingId).catch(() => undefined);
            throw isSendCalled ? sendUnknown() : uploadFailed();
        });

export const runtimeBackend = (runtime: RuntimeSurface, options: RuntimeBackendOptions = {}): AgentBackend => {
    const sendImages = options.put ? sendImagesThrough(options.put, options.hold ?? withCloudHold) : undefined;
    const cloud = (): AgentCloud => {
        const server = runtime.session.getActiveServerContext();
        const id = server.kind === 'cloud' && server.cloudId ? server.cloudId : RELAY_CLOUD_ID;
        const { session } = runtime;
        const me = session.getUidInCloud ? session.getUidInCloud(id) : session.getIdentityContext().userId;
        return { id, me: me ?? '' };
    };
    const repositories = (): RuntimeRepositories => runtime.data.getCloudRepositories(cloud().id);

    const joinedAs = new Map<string, string>();
    let joinedFor = '';
    const scopeKey = (): string => `${cloud().id}|${cloud().me}`;
    const noteJoins = (channels: RuntimeChannel[], key: string): void => {
        if (key !== scopeKey()) return;
        if (joinedFor !== key) {
            joinedAs.clear();
            joinedFor = key;
        }
        for (const channel of channels) {
            if (channel.$join?.userId) joinedAs.set(channel.id, channel.$join.userId);
        }
    };

    const syncedAt = new Map<string, number>();
    type Channels = RuntimeRepositories['channel'];
    const syncedChannels = async (channel: Channels): Promise<RuntimeChannel[] | null> => {
        if (!channel.syncChannels || !channel.cacheReadList) return null;
        const key = scopeKey();
        const result = await channel.syncChannels(syncedAt.get(key) ?? 0);
        syncedAt.set(key, result.syncedAt);
        const cached = await channel.cacheReadList({});
        const list = (cached?.list ?? []).filter(item => !!item.id && !item.id.startsWith(OPTIMISTIC_ROOM));
        if (list.length === 0) return null;
        noteJoins(list, key);
        return list;
    };

    const pagedChannels = async (channel: Channels): Promise<RuntimeChannel[]> => {
        const byId = new Map<string, RuntimeChannel>();
        const key = scopeKey();
        for (let page = 0; page < MAX_ROOM_PAGES; page += 1) {
            const result = await channel.fetchList({ page, limit: ROOM_PAGE });
            noteJoins(result.list, key);
            result.list.forEach(item => byId.set(item.id, item));
            const total = typeof result.total === 'number' ? result.total : undefined;
            const seenAll = total !== undefined ? (page + 1) * ROOM_PAGE >= total : result.list.length < ROOM_PAGE;
            if (seenAll || result.list.length === 0) break;
        }
        return [...byId.values()];
    };

    const listedChannels = async (
        channel: Channels = repositories().channel
    ): Promise<{ list: RuntimeChannel[]; isSynced: boolean }> => {
        const synced = await syncedChannels(channel).catch(() => null);
        return synced ? { list: synced, isSynced: true } : { list: await pagedChannels(channel), isSynced: false };
    };
    const listedRooms = async (): Promise<{ list: AgentRoom[]; isSynced: boolean }> => {
        const { list, isSynced } = await listedChannels();
        return { list: list.map(toRoom), isSynced };
    };
    const titlesOf = createRoomTitles();
    const rooms = async (): Promise<AgentRoom[]> => {
        const { id: cloudId, me } = cloud();
        const { siteId } = runtime.session.getActiveServerContext();
        const repository = repositories();
        const { list } = await listedChannels(repository.channel);
        const titles = await titlesOf(list, { cloudId, me, siteId }, repository);
        return list.map(channel => ({ ...toRoom(channel), title: titles.get(channel.id) ?? channel.name ?? '' }));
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
                .filter(isSent)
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
        ...(sendImages ? { sendImages } : {}),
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
                .filter(isSent)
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
            const { channel, user, join } = repositories();
            const room = (await listedChannels(channel)).list.find(item => item.id === channelId);
            if (!room) return [];
            await user.refreshList({ channelId });
            const roster = await user.cacheReadList({ channelId });
            const joins = await join.cacheReadList({ channelId });
            const byId = new Map((roster?.list ?? []).map(member => [member.id, member]));
            const joinOf = new Map((joins?.list ?? []).map(item => [item.userId, item]));
            return (room.memberIds ?? []).map(userId => ({
                userId,
                name: byId.get(userId)?.name ?? byId.get(userId)?.nick ?? '',
                role: isRoomOwner(room, joinOf.get(userId), userId) ? 'owner' : 'member',
                left: false,
            }));
        },
        subscribe(listener: (incoming: AgentIncoming) => void, options: AgentSubscribeOptions = {}) {
            let stopped = false;
            let stop: (() => void) | undefined;
            let retry: ReturnType<typeof setTimeout> | undefined;
            const seen = new Map<string, number>();
            const chains = new Map<string, Promise<void>>();
            let scope: AgentScope | null = null;
            let state: AgentSourceStatus['state'] | null = null;
            let epoch = 0;
            let run = 0;
            let listed = false;
            const isConnected = (): boolean => {
                const socket = runtime.connection?.getRuntimeSocketState();
                return !socket || (socket.isConnected && socket.isVerified);
            };
            let connected = isConnected();
            const watching = new Map<string, AgentRoom>();
            const missed = new Map<string, number>();
            const settling = new Set<() => void>();
            const wake = (): void => [...settling].forEach(look => look());
            let inFlight = 0;
            let watched = '';
            const scopeNow = (): AgentScope => ({ cloudId: cloud().id, userId: cloud().me });
            const settle = (): void => {
                if (stopped || !scope) return;
                const next = !connected ? 'disconnected' : listed && inFlight === 0 ? 'ready' : 'catching-up';
                if (next === state || (state === 'ready' && next === 'catching-up')) return;
                state = next;
                options.onStatus?.({ state: next, scope });
            };
            const invalidate = (ended: AgentScope, next: AgentScope): void => {
                epoch += 1;
                stop?.();
                stop = undefined;
                watched = '';
                watching.clear();
                missed.clear();
                seen.clear();
                chains.clear();
                listed = false;
                inFlight = 0;
                scope = null;
                state = null;
                const isSignedOut = !next.userId && (next.cloudId === RELAY_CLOUD_ID || next.cloudId === ended.cloudId);
                const reason = isSignedOut
                    ? 'signed-out'
                    : next.cloudId !== ended.cloudId
                      ? 'cloud-changed'
                      : 'account-changed';
                wake();
                options.onStatus?.({ state: 'invalidated', scope: ended, reason });
            };
            const inScope = (): boolean => {
                if (stopped) return false;
                if (!scope) return true;
                const next = scopeNow();
                if (sameScope(scope, next)) return true;
                invalidate(scope, next);
                if (retry) clearTimeout(retry);
                start();
                return false;
            };
            const live = (started: number): boolean => started === epoch && inScope() && started === epoch;
            const incomingOf = async (
                chat: RuntimeChat,
                isDirect: boolean,
                me: string,
                started: number
            ): Promise<AgentIncoming | null> => {
                const mine = (userId: string): boolean =>
                    !!userId && (userId === me || userId === joinedAs.get(chat.channelId));
                const isOwn = mine(authorOf(chat));
                if ((isOwn && !options.includeOwn) || !isMessage(chat)) return null;
                const parent = chat.parentId
                    ? await repositories()
                          .chat.cacheRead(parentChatId(chat.channelId, chat.parentId))
                          .catch(() => null)
                    : null;
                if (!live(started)) return null;
                const message = toMessage(chat);
                return {
                    message,
                    isDirect,
                    mentionsMe: message.mention.all || message.mention.userIds.some(mine),
                    repliesToMe: !!parent && mine(authorOf(parent)),
                    isOwn,
                    ...(scope ? { cloudId: scope.cloudId } : {}),
                };
            };
            const deliverOne = async (
                chat: RuntimeChat,
                direct: Set<string>,
                me: string,
                started: number
            ): Promise<void> => {
                const incoming = await incomingOf(chat, direct.has(chat.channelId), me, started);
                if (incoming) listener(incoming);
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
                const started = epoch;
                const cloudId = scope?.cloudId;
                inFlight += 1;
                const previous = chains.get(entry.channelId) ?? Promise.resolve();
                const next = previous
                    .then(async () => {
                        if (!live(started)) return;
                        const { arrived, gaps } = await arrivedSince(entry, after);
                        if (!live(started)) return;
                        gaps.forEach(gap => options.onGap?.({ ...gap, ...(cloudId ? { cloudId } : {}) }));
                        for (const chat of arrived) await deliverOne(chat, direct, me, started);
                    })
                    .catch(() => undefined)
                    .then(() => {
                        if (started !== epoch) return;
                        inFlight -= 1;
                        settle();
                    });
                chains.set(entry.channelId, next);
            };
            const observe = (latest: AgentRoom[], isSynced: boolean): void => {
                const current = scope;
                const found = new Set(latest.map(room => room.id));
                found.forEach(id => missed.delete(id));
                const absent = isSynced ? [...watching.keys()].filter(id => !found.has(id)) : [];
                absent.forEach(id => missed.set(id, (missed.get(id) ?? 0) + 1));
                const gone = absent.filter(id => (missed.get(id) ?? 0) >= MISSES_BEFORE_LEFT);
                gone.forEach(id => {
                    watching.delete(id);
                    missed.delete(id);
                });
                latest.forEach(room => watching.set(room.id, room));
                if (current) {
                    gone.forEach(channelId =>
                        options.onStatus?.({ state: 'invalidated', scope: current, reason: 'room-left', channelId })
                    );
                }
                const list = [...watching.values()];
                const key = list
                    .map(room => room.id)
                    .sort()
                    .join(',');
                if (key === watched && stop) return;
                stop?.();
                stop = undefined;
                for (const room of list) {
                    if (!seen.has(room.id) && room.chatNo > 0) seen.set(room.id, room.chatNo);
                }
                const me = cloud().me;
                const cid = cloud().id;
                const started = epoch;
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
                        if (started !== epoch || !inScope() || started !== epoch) return;
                        for (const entry of results) {
                            const previous = seen.get(entry.channelId);
                            seen.set(entry.channelId, Math.max(previous ?? 0, entry.lastNo));
                            if (previous === undefined || entry.lastNo <= previous) continue;
                            deliver(entry, previous, direct, me);
                        }
                        wake();
                    }
                );
                stop = () => {
                    unobserve();
                    synced.forEach(dispose => dispose());
                };
                watched = key;
            };
            const again = (ms: number): void => {
                retry = setTimeout(start, ms);
                (retry as { unref?: () => void }).unref?.();
            };
            const start = (): void => {
                run += 1;
                const mine = run;
                const asked = scopeNow();
                if (!asked.userId) {
                    again(CHECK_MS);
                    return;
                }
                if (!scope) {
                    scope = asked;
                    connected = isConnected();
                    settle();
                }
                listedRooms()
                    .then(({ list, isSynced }) => {
                        if (stopped || mine !== run || !inScope() || mine !== run) return;
                        observe(list, isSynced);
                        listed = true;
                        wake();
                        settle();
                        again(ROOM_REFRESH_MS);
                    })
                    .catch(() => {
                        if (!stopped && mine === run) again(SUBSCRIBE_RETRY_MS);
                    });
            };
            const check = (): void => {
                if (!inScope()) return;
                const up = isConnected();
                if (up === connected) return;
                connected = up;
                if (!up) {
                    settle();
                    return;
                }
                listed = false;
                settle();
                if (retry) clearTimeout(retry);
                start();
            };
            const poll = setInterval(check, CHECK_MS);
            (poll as { unref?: () => void }).unref?.();
            start();
            const refused = (reason: 'not-ready' | 'not-watched'): AgentReplay => ({
                head: null,
                reason,
                messages: [],
                gaps: [],
            });
            const isSettled = (channelId: string): boolean =>
                listed && (!watching.has(channelId) || seen.has(channelId));
            const untilSettled = (channelId: string, started: number): Promise<boolean> =>
                new Promise(resolve => {
                    const done = (ok: boolean): void => {
                        clearTimeout(timer);
                        settling.delete(look);
                        resolve(ok);
                    };
                    const look = (): void => {
                        if (stopped || started !== epoch) done(false);
                        else if (isSettled(channelId)) done(true);
                    };
                    const timer = setTimeout(() => done(false), REPLAY_WAIT_MS);
                    (timer as { unref?: () => void }).unref?.();
                    settling.add(look);
                    look();
                });
            const replay = async (channelId: string, after: number): Promise<AgentReplay> => {
                const started = epoch;
                const cloudId = scope?.cloudId;
                if (stopped || !cloudId) return refused('not-ready');
                if (!(await untilSettled(channelId, started)) || !live(started)) return refused('not-ready');
                const room = watching.get(channelId);
                const head = seen.get(channelId);
                if (!room || head === undefined) return refused('not-watched');
                if (after >= head) return { head, messages: [], gaps: [] };
                const { arrived, gaps } = await arrivedSince(
                    { channelId, lastNo: head, chat: null },
                    Math.max(0, after)
                );
                if (!live(started)) return refused('not-ready');
                const me = cloud().me;
                const messages: AgentIncoming[] = [];
                for (const chat of arrived) {
                    const incoming = await incomingOf(chat, room.stereo === 'dm', me, started);
                    if (incoming) messages.push(incoming);
                }
                if (!live(started)) return refused('not-ready');
                return { head, messages, gaps: gaps.map(gap => ({ ...gap, cloudId })) };
            };
            const end = (): void => {
                stopped = true;
                if (retry) clearTimeout(retry);
                clearInterval(poll);
                stop?.();
            };
            return Object.assign(end, { replay });
        },
    };
};
