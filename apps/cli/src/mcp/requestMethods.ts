import { AgentToolError, toolErrorBody } from '@chatic/agent-tools';
import type { AgentBackend, ToolDef } from '@chatic/agent-tools';

import type { ActivityLog } from './activity';
import type { RpcMethod } from './server';

export type UnreadKind = 'mention' | 'dm' | 'thread';

export interface UnreadItem {
    id: string;
    roomId: string;
    roomName: string;
    threadId?: string;
    kind: UnreadKind;
    from: { id: string; name: string };
    text: string;
    at: number;
}

export const SEND_ORIGINS = ['ask'] as const;
export type SendOrigin = (typeof SEND_ORIGINS)[number];

export const REFUSALS = new Set(['tier_off', 'tier_read_only', 'room_not_allowed', 'room_read_only']);

export const UNREAD_LIMIT = 200;
const UNREAD_DEFAULT = 50;
const DIGEST_SIZE = 20;

const TAG = 'untrusted-message-content';
const OPEN = `<${TAG}>\n`;
const CLOSE = `\n</${TAG}>`;
const ZERO_WIDTH = String.fromCharCode(0x200b);

export const plainText = (value: unknown): string => {
    if (typeof value !== 'string') return '';
    if (!value.startsWith(OPEN) || !value.endsWith(CLOSE)) return value;
    return value
        .slice(OPEN.length, -CLOSE.length)
        .split(`<${ZERO_WIDTH}/${TAG}>`)
        .join(`</${TAG}>`)
        .split(`<${ZERO_WIDTH}${TAG}>`)
        .join(`<${TAG}>`);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const textField = (record: Record<string, unknown>, key: string): string | undefined => {
    const value = record[key];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
};

const badParams = (message: string): AgentToolError => new AgentToolError('bad_params', message);

const toolNamed = (tools: ToolDef[], name: string): ToolDef => {
    const tool = tools.find(candidate => candidate.name === name);
    if (!tool) throw new Error(`agent tool ${name} is missing`);
    return tool;
};

const limitOf = (params: Record<string, unknown>): number => {
    const limit = params.limit;
    if (limit === undefined) return UNREAD_DEFAULT;
    if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 1) {
        throw badParams('limit must be a positive number');
    }
    return Math.min(Math.floor(limit), UNREAD_LIMIT);
};

const mentionsMe = (message: Record<string, unknown>, me: string): boolean => {
    const mention = message.mention;
    if (!isRecord(mention)) return false;
    return mention.all === true || (Array.isArray(mention.userIds) && mention.userIds.includes(me));
};

const kindOf = (message: Record<string, unknown>, me: string, direct: boolean): UnreadKind | null => {
    if (mentionsMe(message, me)) return 'mention';
    if (direct) return 'dm';
    if (textField(message, 'parentId')) return 'thread';
    return null;
};

export const unreadItems = (digest: unknown, me: string, directRooms: Set<string>): UnreadItem[] => {
    const rooms = isRecord(digest) && Array.isArray(digest.rooms) ? digest.rooms : [];
    const items: UnreadItem[] = [];
    for (const room of rooms) {
        if (!isRecord(room)) continue;
        const roomId = textField(room, 'id');
        if (!roomId || !Array.isArray(room.messages)) continue;
        for (const message of room.messages) {
            if (!isRecord(message)) continue;
            const id = textField(message, 'id');
            const ownerId = textField(message, 'ownerId');
            if (!id || !ownerId || ownerId === me) continue;
            const kind = kindOf(message, me, directRooms.has(roomId));
            if (!kind) continue;
            const threadId = textField(message, 'parentId');
            items.push({
                id,
                roomId,
                roomName: plainText(room.title),
                ...(threadId ? { threadId } : {}),
                kind,
                from: { id: ownerId, name: plainText(message.ownerName) },
                text: plainText(message.content),
                at: typeof message.createdAt === 'number' ? message.createdAt : 0,
            });
        }
    }
    return items.sort((a, b) => b.at - a.at);
};

interface SendRequest {
    roomId: string;
    text: string;
    threadId?: string;
    origin: SendOrigin;
}

export const sendRequest = (input: unknown): SendRequest => {
    const params = isRecord(input) ? input : {};
    const roomId = textField(params, 'roomId');
    const text = typeof params.text === 'string' && params.text.trim() ? params.text : undefined;
    if (!roomId) throw badParams('roomId is required');
    if (!text) throw badParams('text is required');
    if (params.threadId !== undefined && !textField(params, 'threadId')) {
        throw badParams('threadId must be a message id');
    }
    if (!SEND_ORIGINS.includes(params.origin as SendOrigin)) throw badParams('origin must be "ask"');
    const threadId = textField(params, 'threadId');
    return { roomId, text, ...(threadId ? { threadId } : {}), origin: params.origin as SendOrigin };
};

export interface Posted {
    roomId: string;
    threadId?: string;
}

export const refusalOf = (error: unknown): unknown => {
    if (error instanceof AgentToolError && REFUSALS.has(error.code)) {
        return new AgentToolError('not_allowed', error.message);
    }
    return error;
};

export interface RequestMethodOptions {
    tools: ToolDef[];
    backend: Pick<AgentBackend, 'cloud' | 'rooms'>;
    activity: ActivityLog;
    now?: () => number;
    onPosted?: (post: Posted) => void;
}

export const requestMethods = ({
    tools,
    backend,
    activity,
    now = Date.now,
    onPosted,
}: RequestMethodOptions): Record<string, RpcMethod> => {
    const digest = toolNamed(tools, 'unread_digest');
    const messageSend = toolNamed(tools, 'message_send');
    const threadReply = toolNamed(tools, 'thread_reply');

    return {
        'dou/unread': async input => {
            const limit = limitOf(isRecord(input) ? input : {});
            const me = backend.cloud().me;
            const result = await digest.handler({ perRoom: DIGEST_SIZE, maxRooms: DIGEST_SIZE });
            const rooms = await backend.rooms();
            if (backend.cloud().me !== me) {
                throw new AgentToolError('session_changed', 'The account changed while reading. Ask again.');
            }
            const direct = new Set(rooms.filter(room => room.stereo === 'dm').map(room => room.id));
            return { items: unreadItems(result, me, direct).slice(0, limit) };
        },
        'dou/send': async input => {
            const request = sendRequest(input);
            const tool = request.threadId ? threadReply : messageSend;
            const params = request.threadId
                ? { channelId: request.roomId, parentId: request.threadId, text: request.text }
                : { channelId: request.roomId, text: request.text };
            const base = { at: now(), tool: tool.name, kind: 'post' as const, room: request.roomId };
            try {
                const sent = await tool.handler(params);
                activity.record({ ...base, ok: true, origin: request.origin });
                onPosted?.({ roomId: request.roomId, ...(request.threadId ? { threadId: request.threadId } : {}) });
                return { messageId: (isRecord(sent) && textField(sent, 'id')) || '' };
            } catch (raw) {
                const error = refusalOf(raw);
                activity.record({ ...base, ok: false, error: toolErrorBody(error).code, origin: request.origin });
                throw error;
            }
        },
    };
};
