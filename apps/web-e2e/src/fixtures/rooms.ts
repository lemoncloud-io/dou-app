import { SocketRefusal, type FakeBackend, type SocketHandler } from './backend';
import { GUEST, SELF_CHANNEL, selfJoin } from './guest';

export const MINA = { uid: '900002', nick: 'Mina' } as const;

export const DM_CHANNEL = {
    id: 'e2e-dm-mina',
    name: MINA.nick,
    stereo: 'dm',
    sid: GUEST.sid,
    $: { sid: GUEST.sid },
    ownerId: MINA.uid,
    memberNo: 2,
    chatNo: 1,
    memberIds: [GUEST.uid, MINA.uid],
    createdAt: GUEST.createdAt,
    updatedAt: GUEST.createdAt,
    $join: { nick: MINA.nick },
};

export const chatView = (channelId: string, chatNo: number, content: string, ownerId: string = MINA.uid) => ({
    id: `${channelId}:${chatNo}`,
    channelId,
    chatNo,
    content,
    stereo: 'text',
    ownerId,
    owner$: { id: ownerId, name: ownerId === MINA.uid ? MINA.nick : GUEST.uid },
    createdAt: GUEST.createdAt + chatNo * 60_000,
    updatedAt: GUEST.createdAt + chatNo * 60_000,
});

export const DM_FIRST_MESSAGE = 'Are we still on for Friday?';

export interface FixtureRoom {
    channel: { id: string; chatNo: number } & Record<string, unknown>;
    members: { id: string; name: string }[];
    chats: ReturnType<typeof chatView>[];
    left?: boolean;
}

export const dmRoom = (): FixtureRoom => ({
    channel: { ...DM_CHANNEL },
    members: [
        { id: GUEST.uid, name: GUEST.uid },
        { id: MINA.uid, name: MINA.nick },
    ],
    chats: [chatView(DM_CHANNEL.id, 1, DM_FIRST_MESSAGE)],
});

export const alreadyRead = (room: FixtureRoom): FixtureRoom => ({
    ...room,
    channel: { ...room.channel, $join: { ...DM_CHANNEL.$join, chatNo: room.channel.chatNo } },
});

export const JUNO = { uid: '900003', nick: 'Juno' } as const;

export const leftDmRoom = (): FixtureRoom => ({
    channel: {
        id: 'e2e-dm-juno',
        name: JUNO.nick,
        stereo: 'dm',
        sid: GUEST.sid,
        $: { sid: GUEST.sid },
        ownerId: JUNO.uid,
        memberNo: 1,
        chatNo: 1,
        memberIds: [JUNO.uid],
        createdAt: GUEST.createdAt,
        updatedAt: GUEST.createdAt,
    },
    members: [{ id: JUNO.uid, name: JUNO.nick }],
    chats: [chatView('e2e-dm-juno', 1, 'See you around.', JUNO.uid)],
    left: true,
});

const joinOf = (channelId: string, userId: string, chatNo = 0, joined = 1) => ({
    id: `${channelId}@${userId}`,
    channelId,
    userId,
    joined,
    chatNo,
});

const channelIdOf = (data: unknown): string | undefined => {
    const payload = (data ?? {}) as { id?: string; channelId?: string };
    return payload.channelId ?? payload.id;
};

export const joinTargetOf = (data: unknown): { channelId: string; userId: string } => {
    const { id = '', channelId, userId } = (data ?? {}) as { id?: string; channelId?: string; userId?: string };
    const at = id.lastIndexOf('@');
    return {
        channelId: channelId ?? (at < 0 ? id : id.slice(0, at)),
        userId: userId ?? (at < 0 ? GUEST.uid : id.slice(at + 1)),
    };
};

export const roomsSocket = (backend: FakeBackend, rooms: FixtureRoom[]): Record<string, SocketHandler> => {
    const byId = new Map(rooms.map(room => [room.channel.id, room]));
    const readUpTo = new Map(
        rooms.map(room => [room.channel.id, (room.channel['$join'] as { chatNo?: number } | undefined)?.chatNo ?? 0])
    );
    const joinIn = (room: FixtureRoom, userId: string) => {
        const { id } = room.channel;
        if (userId === GUEST.uid) return joinOf(id, userId, readUpTo.get(id), room.left ? 0 : 1);
        return joinOf(id, userId, 0, room.members.some(member => member.id === userId) ? 1 : 0);
    };
    const listed = [SELF_CHANNEL, ...rooms.filter(room => !room.left).map(room => room.channel)];
    const roomOf = (data: unknown): FixtureRoom | null => {
        const id = channelIdOf(data) ?? '';
        if (id === SELF_CHANNEL.id) return null;
        const room = byId.get(id);
        if (!room) throw new SocketRefusal(`403 FORBIDDEN - not a member of channel[${id}]`);
        return room;
    };
    return {
        'channel.sync': () => ({ list: listed, ids: listed.map(c => c.id), syncedAt: GUEST.createdAt }),
        'channel.get': data => roomOf(data)?.channel ?? SELF_CHANNEL,
        'channel.sync-users': data => {
            const room = roomOf(data);
            const members = room?.members ?? [{ id: GUEST.uid, name: backend.deviceId }];
            const channelId = room?.channel.id ?? SELF_CHANNEL.id;
            return {
                list: members.map(member => ({
                    ...member,
                    $join: room ? joinIn(room, member.id) : joinOf(channelId, member.id),
                })),
                ids: members.map(member => member.id),
                syncedAt: GUEST.createdAt,
            };
        },
        'join.get': data => {
            const { channelId, userId } = joinTargetOf(data);
            const room = roomOf({ channelId });
            return room ? joinIn(room, userId) : selfJoin;
        },
        'chat.read': data => {
            const room = roomOf(data);
            const { chatNo = 0 } = (data ?? {}) as { chatNo?: number };
            if (!room) return joinOf(SELF_CHANNEL.id, GUEST.uid, chatNo);
            readUpTo.set(room.channel.id, Math.max(readUpTo.get(room.channel.id) ?? 0, chatNo));
            return joinIn(room, GUEST.uid);
        },
        'chat.feed': data => feedPage(roomOf(data)?.chats ?? [], data),
    };
};

export const FEED_DEFAULT_LIMIT = 20;

export const feedPage = (chats: FixtureRoom['chats'], data: unknown) => {
    const { cursorNo, limit = FEED_DEFAULT_LIMIT } = (data ?? {}) as { cursorNo?: number; limit?: number };
    const newestFirst = [...chats].sort((a, b) => b.chatNo - a.chatNo);
    const below = cursorNo ? newestFirst.filter(chat => chat.chatNo < cursorNo) : newestFirst;
    const list = below.slice(0, limit);
    const oldest = list[list.length - 1]?.chatNo ?? 0;
    return {
        list,
        limit,
        cursorNo: below.length > list.length ? oldest : 0,
        readNo: newestFirst[0]?.chatNo ?? 0,
        total: chats.length,
    };
};

export const cutFeedPage = (chats: FixtureRoom['chats'], data: unknown, rowsPerPage: number) => {
    const page = feedPage(chats, data);
    const list = page.list.slice(0, rowsPerPage);
    if (list.length === page.list.length) return page;
    const newest = list[0]?.chatNo ?? 0;
    const oldest = list[list.length - 1]?.chatNo ?? 0;
    return { ...page, list, limit: newest - oldest + 1, cursorNo: oldest };
};

export const longDmRoom = (count: number): FixtureRoom => {
    const room = dmRoom();
    room.chats = Array.from({ length: count }, (_, index) =>
        chatView(DM_CHANNEL.id, index + 1, historyLine(index + 1))
    );
    room.channel.chatNo = count;
    return alreadyRead(room);
};

export const historyLine = (chatNo: number): string => `History line ${chatNo}`;

export const chatSendSocket = (
    rooms: FixtureRoom[],
    selfChats: FixtureRoom['chats'] = []
): { handlers: Record<string, SocketHandler>; sends: { channelId: string; content: string }[] } => {
    const sends: { channelId: string; content: string }[] = [];
    const handlers: Record<string, SocketHandler> = {
        'chat.send': data => {
            const { channelId = '', content = '' } = (data ?? {}) as { channelId?: string; content?: string };
            const room = rooms.find(candidate => candidate.channel.id === channelId);
            if (!room && channelId !== SELF_CHANNEL.id) {
                throw new SocketRefusal(`403 FORBIDDEN - not a member of channel[${channelId}]`);
            }
            const chats = room ? room.chats : selfChats;
            const chatNo = (chats[chats.length - 1]?.chatNo ?? 0) + 1;
            const row = chatView(channelId, chatNo, content, GUEST.uid);
            chats.push(row);
            if (room) room.channel.chatNo = chatNo;
            sends.push({ channelId, content });
            return row;
        },
    };
    return { handlers, sends };
};
