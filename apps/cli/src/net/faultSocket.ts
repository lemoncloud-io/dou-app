import type { SocketCloseReason, SocketEventInput, SocketState } from '@chatic/agent-tools';
import type { TransportPort } from '@chatic/ports';

import type { DropReason, NetSwitch } from './netSwitch';
import { frameTracker } from './socketFrames';

export type SocketLike = ReturnType<TransportPort['createSocket']>;

type EventType = 'open' | 'close' | 'error' | 'message';
type Listener = (event?: unknown) => void;

const EVENT_TYPES: readonly EventType[] = ['open', 'close', 'error', 'message'];

const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 3;
const ABNORMAL_CLOSE = 1006;

export interface FaultSocketOptions {
    net: NetSwitch;
    record: (input: SocketEventInput) => void;
    socket: number;
    host?: string;
    opening: Extract<SocketState, 'connecting' | 'reconnecting'>;
    now?: () => number;
    schedule?: (run: () => void, ms: number) => void;
}

const emitter = () => {
    const listeners = new Map<EventType, Map<Listener, boolean>>();
    return {
        add(type: EventType, listener: Listener, once: boolean) {
            const bucket = listeners.get(type) ?? new Map<Listener, boolean>();
            bucket.set(listener, once);
            listeners.set(type, bucket);
        },
        remove(type: EventType, listener: Listener) {
            listeners.get(type)?.delete(listener);
        },
        emit(type: EventType, event?: unknown) {
            const bucket = listeners.get(type);
            if (!bucket) return;
            for (const [listener, once] of [...bucket]) {
                if (once) bucket.delete(listener);
                listener(event);
            }
        },
    };
};

const closeQuietly = (socket: SocketLike, reason: string): void => {
    try {
        socket.close(1000, reason);
    } catch {
        return;
    }
};

const closeCode = (event: unknown): number | undefined => {
    const code = (event as { code?: unknown } | undefined)?.code;
    return typeof code === 'number' ? code : undefined;
};

export const faultSocket = (
    open: (() => SocketLike) | null,
    {
        net,
        record,
        socket,
        host,
        opening,
        now = Date.now,
        schedule = (run, ms) => void setTimeout(run, ms),
    }: FaultSocketOptions
): SocketLike => {
    const events = emitter();
    const frames = frameTracker(socket, now);
    const base = { socket, ...(host ? { host } : {}) };
    let real: SocketLike | null = null;
    let ended = false;
    let closedByClient = false;
    let opened = false;
    let lastDue = 0;
    let untrack = (): void => undefined;

    const note = (entry: () => SocketEventInput): void => {
        try {
            record(entry());
        } catch {
            return;
        }
    };

    const end = (reason: SocketCloseReason, code?: number): void => {
        if (ended) return;
        ended = true;
        untrack();
        frames.clear();
        note(() => ({ ...base, kind: 'state', state: 'closed', reason, ...(code !== undefined ? { code } : {}) }));
    };

    const fail = (reason: DropReason): void => {
        if (ended) return;
        end(reason, ABNORMAL_CLOSE);
        const detached = real;
        real = null;
        if (detached) closeQuietly(detached, reason);
        events.emit('error', { type: 'error', message: reason });
        events.emit('close', { type: 'close', code: ABNORMAL_CLOSE, reason: '', wasClean: false });
    };

    note(() => ({ ...base, kind: 'state', state: opening }));

    if (open) {
        real = open();
        const attached = real;
        for (const type of EVENT_TYPES) {
            attached.addEventListener(type, (event?: unknown) => {
                if (real !== attached) return;
                if (type === 'open') {
                    opened = true;
                    note(() => ({ ...base, kind: 'state', state: 'open' }));
                }
                if (type === 'message') note(() => frames.in((event as { data?: unknown } | undefined)?.data));
                if (type === 'close') {
                    end(closedByClient ? 'client' : opened ? 'server' : 'failed', closeCode(event));
                    real = null;
                }
                events.emit(type, event);
            });
        }
        untrack = net.track({ drop: fail });
    } else {
        schedule(() => fail('offline'), 0);
    }

    return {
        get readyState() {
            if (ended) return CLOSED;
            return real ? real.readyState : CONNECTING;
        },
        send(data: string) {
            const target = real;
            if (!target || ended) throw new Error('503 SOCKET NOT CONNECTED - faultSocket.send()');
            note(() => frames.out(data));
            const latency = net.state().latencyMs;
            if (latency <= 0 && lastDue <= now()) {
                target.send(data);
                return;
            }
            const due = Math.max(lastDue, now() + latency);
            lastDue = due;
            schedule(
                () => {
                    if (real === target && target.readyState === OPEN) target.send(data);
                },
                Math.max(due - now(), 0)
            );
        },
        close(code?: number, reason?: string) {
            closedByClient = true;
            const target = real;
            if (!target) {
                end('client', code);
                return;
            }
            if (lastDue <= now()) {
                target.close(code, reason);
                return;
            }
            schedule(() => {
                if (real === target) target.close(code, reason);
            }, lastDue - now());
        },
        addEventListener(type: EventType, listener: Listener, options?: { once?: boolean }) {
            events.add(type, listener, options?.once === true);
        },
        removeEventListener(type: EventType, listener: Listener) {
            events.remove(type, listener);
        },
    };
};
