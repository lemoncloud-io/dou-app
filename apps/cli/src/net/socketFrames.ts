import type { SocketEventInput } from '@chatic/agent-tools';

export const MAX_PENDING = 500;
export const MAX_PARSED_FRAME = 16 * 1024;

export interface Frame {
    type?: string;
    mid?: string;
    roomId?: string;
    errorCode?: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);

const codeOf = (value: unknown): number | undefined => {
    const number = typeof value === 'string' && /^\d{3}$/.test(value) ? Number(value) : value;
    return typeof number === 'number' && Number.isInteger(number) && number > 0 ? number : undefined;
};

const HEAD = 512;

const field = (head: string, key: string): string | undefined => {
    const match = new RegExp(`"${key}"\\s*:\\s*"([^"\\\\]{1,128})"`).exec(head);
    return match?.[1];
};

const headFrame = (raw: string): Frame => {
    const head = raw.slice(0, HEAD);
    const type = field(head, 'type');
    const mid = field(head, 'mid');
    return { ...(type ? { type } : {}), ...(mid ? { mid } : {}) };
};

const roomOf = (type: string | undefined, data: Record<string, unknown>): string | undefined =>
    text(data.channelId) ?? text(data.roomId) ?? (type?.startsWith('channel.') ? text(data.id) : undefined);

export const frameOf = (raw: unknown): Frame => {
    if (typeof raw !== 'string') return {};
    if (raw.length > MAX_PARSED_FRAME) return headFrame(raw);
    let message: unknown;
    try {
        message = JSON.parse(raw);
    } catch {
        return {};
    }
    if (!isRecord(message)) return {};
    const type = text(message.type);
    const data = isRecord(message.data) ? message.data : {};
    const roomId = roomOf(type, data);
    const errorCode = type?.endsWith(':error') ? codeOf(message.errorCode) : undefined;
    const mid = text(message.mid);
    return {
        ...(type ? { type } : {}),
        ...(mid ? { mid } : {}),
        ...(roomId ? { roomId } : {}),
        ...(errorCode !== undefined ? { errorCode } : {}),
    };
};

interface Pending {
    at: number;
    roomId?: string;
}

export interface FrameTracker {
    out(raw: unknown): SocketEventInput;
    in(raw: unknown): SocketEventInput;
    clear(): void;
}

export const frameTracker = (socket: number, now: () => number): FrameTracker => {
    const pending = new Map<string, Pending>();
    return {
        out(raw) {
            const { type, mid, roomId } = frameOf(raw);
            if (mid) {
                pending.delete(mid);
                pending.set(mid, { at: now(), ...(roomId ? { roomId } : {}) });
                if (pending.size > MAX_PENDING) pending.delete(pending.keys().next().value as string);
            }
            return { kind: 'out', socket, ...(type ? { type } : {}), ...(roomId ? { roomId } : {}) };
        },
        in(raw) {
            const { type, mid, roomId, errorCode } = frameOf(raw);
            const request = mid ? pending.get(mid) : undefined;
            if (mid && request) pending.delete(mid);
            const room = roomId ?? request?.roomId;
            return {
                kind: 'in',
                socket,
                ...(type ? { type } : {}),
                ...(room ? { roomId: room } : {}),
                ...(errorCode !== undefined ? { errorCode } : {}),
                ...(request ? { ms: Math.max(now() - request.at, 0) } : {}),
            };
        },
        clear: () => pending.clear(),
    };
};
