export type SocketEventKind = 'state' | 'in' | 'out';

export type SocketState = 'connecting' | 'reconnecting' | 'open' | 'closed';

export type SocketCloseReason = 'offline' | 'dropped' | 'client' | 'server' | 'failed';

export interface SocketEvent {
    seq: number;
    at: number;
    kind: SocketEventKind;
    socket: number;
    host?: string;
    state?: SocketState;
    reason?: SocketCloseReason;
    code?: number;
    type?: string;
    roomId?: string;
    errorCode?: number;
    ms?: number;
}

export type SocketEventInput = Omit<SocketEvent, 'seq' | 'at'>;

export type SocketEventFilter = (entry: SocketEvent) => boolean;

export interface SocketEventQuery {
    cursor: number;
    limit: number;
    visible?: () => SocketEventFilter;
}

export interface SocketEventPage {
    entries: SocketEvent[];
    cursor: number;
    latest: number;
}

export interface SocketEventLog {
    record(input: SocketEventInput): SocketEvent;
    read(query: SocketEventQuery): SocketEventPage;
    wait(query: SocketEventQuery, timeoutMs: number): Promise<SocketEventPage>;
    latest(): number;
    listen(listener: (entry: SocketEvent) => void): () => void;
}

export interface SocketEventLogOptions {
    capacity?: number;
    now?: () => number;
}

export const SOCKET_EVENT_CAPACITY = 500;

export const ROOM_FREE_TYPES: readonly string[] = ['auth.', 'system.', 'device.'];

export const isRoomFree = (type: string | undefined): boolean =>
    type !== undefined && ROOM_FREE_TYPES.some(prefix => type.startsWith(prefix));

export const SOCKET_EVENT_FIELDS: readonly (keyof SocketEvent)[] = [
    'seq',
    'at',
    'kind',
    'socket',
    'host',
    'state',
    'reason',
    'code',
    'type',
    'roomId',
    'errorCode',
    'ms',
];

const KINDS: readonly SocketEventKind[] = ['state', 'in', 'out'];
const STATES: readonly SocketState[] = ['connecting', 'reconnecting', 'open', 'closed'];
const REASONS: readonly SocketCloseReason[] = ['offline', 'dropped', 'client', 'server', 'failed'];
const NAME = /^[A-Za-z0-9_.:-]{1,80}$/;
const ID = /^[A-Za-z0-9_.:@-]{1,128}$/;
const HOST = /^[A-Za-z0-9.-]{1,253}(:\d{1,5})?$/;

const count = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : undefined;

const matching = (value: unknown, pattern: RegExp): string | undefined =>
    typeof value === 'string' && pattern.test(value) ? value : undefined;

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
    allowed.includes(value as T) ? (value as T) : undefined;

const cleanEntry = (seq: number, at: number, input: SocketEventInput): SocketEvent => {
    const fields: Partial<SocketEvent> = {
        host: matching(input.host, HOST),
        state: oneOf(input.state, STATES),
        reason: oneOf(input.reason, REASONS),
        code: count(input.code),
        type: matching(input.type, NAME),
        roomId: matching(input.roomId, ID),
        errorCode: count(input.errorCode),
        ms: count(input.ms),
    };
    const entry: SocketEvent = {
        seq,
        at,
        kind: oneOf(input.kind, KINDS) ?? 'state',
        socket: count(input.socket) ?? 0,
    };
    for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined) (entry as unknown as Record<string, unknown>)[key] = value;
    }
    return entry;
};

export const createSocketEventLog = (options: SocketEventLogOptions = {}): SocketEventLog => {
    const capacity = options.capacity ?? SOCKET_EVENT_CAPACITY;
    const now = options.now ?? Date.now;
    const entries: SocketEvent[] = [];
    const waiters = new Set<() => void>();
    const listeners = new Set<(entry: SocketEvent) => void>();
    let seq = 0;
    let waking = false;

    const read = ({ cursor, limit, visible }: SocketEventQuery): SocketEventPage => {
        const from = cursor > seq ? 0 : cursor;
        const shown = visible?.();
        const found: SocketEvent[] = [];
        for (const entry of entries) {
            if (found.length >= limit) break;
            if (entry.seq <= from || (shown && !shown(entry))) continue;
            found.push(entry);
        }
        const full = found.length >= limit;
        return { entries: found, cursor: full ? found[found.length - 1].seq : seq, latest: seq };
    };

    const wakeAll = (): void => {
        waking = false;
        for (const wake of [...waiters]) {
            try {
                wake();
            } catch {
                waiters.delete(wake);
            }
        }
    };

    return {
        record(input) {
            seq += 1;
            const entry = cleanEntry(seq, now(), input);
            entries.push(entry);
            if (entries.length > capacity) entries.splice(0, entries.length - capacity);
            if (waiters.size > 0 && !waking) {
                waking = true;
                queueMicrotask(wakeAll);
            }
            for (const listener of [...listeners]) {
                try {
                    listener(entry);
                } catch {
                    listeners.delete(listener);
                }
            }
            return entry;
        },
        read,
        latest: () => seq,
        listen(listener) {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        wait(query, timeoutMs) {
            const found = read(query);
            if (found.entries.length > 0 || timeoutMs <= 0) return Promise.resolve(found);
            return new Promise((resolve, reject) => {
                const settle = (page: () => SocketEventPage): void => {
                    clearTimeout(timer);
                    waiters.delete(wake);
                    try {
                        resolve(page());
                    } catch (error) {
                        reject(error);
                    }
                };
                const wake = (): void => {
                    try {
                        const page = read(query);
                        if (page.entries.length > 0) settle(() => page);
                    } catch (error) {
                        clearTimeout(timer);
                        waiters.delete(wake);
                        reject(error);
                    }
                };
                const timer = setTimeout(() => settle(() => read(query)), timeoutMs);
                waiters.add(wake);
            });
        },
    };
};
