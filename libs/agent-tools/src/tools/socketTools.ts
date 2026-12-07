import { asParams, clampedInt, optionalInt } from '../params';
import { ALL_ROOMS, allowsRoom } from '../settings';
import type { Settings } from '../settings';
import { isRoomFree } from '../socketEvents';
import type { SocketEvent, SocketEventFilter, SocketEventPage } from '../socketEvents';
import { objectSchema } from '../toolTypes';
import type { ToolContext, ToolDef } from '../toolTypes';

const MAX_WAIT_MS = 60_000;
const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

export const socketEventFilter = (settings: Settings): SocketEventFilter => {
    if (settings.allowRooms.includes(ALL_ROOMS)) return () => true;
    return (entry: SocketEvent): boolean => {
        if (entry.kind === 'state') return true;
        if (entry.roomId !== undefined) return allowsRoom(settings, entry.roomId);
        return isRoomFree(entry.type);
    };
};

const reread = (context: ToolContext, page: SocketEventPage, cursor: number, limit: number): SocketEventPage => {
    const visible = socketEventFilter(context.settings());
    if (page.entries.every(visible)) return page;
    return context.socketEvents.read({ cursor, limit, visible: () => visible });
};

export const socketTools = (context: ToolContext): ToolDef[] => [
    {
        name: 'socket_events',
        description:
            "What happened on the engine's chat socket after a cursor: connection changes, and each frame's type, room, server error code and reply time. No message content. Waits up to timeoutMs (max 60000, default 0) when nothing is new. A cursor above latest (the engine restarted) starts again from 0.",
        inputSchema: objectSchema({
            cursor: { type: 'integer' },
            limit: { type: 'integer' },
            timeoutMs: { type: 'integer' },
        }),
        async handler(input) {
            const params = asParams(input);
            context.authorize({ kind: 'read' });
            const cursor = Math.max(optionalInt(params, 'cursor') ?? 0, 0);
            const limit = clampedInt(params, 'limit', DEFAULT_LIMIT, 1, MAX_LIMIT);
            const page = await context.socketEvents.wait(
                { cursor, limit, visible: () => socketEventFilter(context.settings()) },
                clampedInt(params, 'timeoutMs', 0, 0, MAX_WAIT_MS)
            );
            context.authorize({ kind: 'read' });
            return reread(context, page, cursor, limit);
        },
    },
];
