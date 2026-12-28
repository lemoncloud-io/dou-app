export const EVENT_STREAMS = ['rooms', 'socket', 'state'] as const;

export type EventStream = (typeof EVENT_STREAMS)[number];

export const EVENT_NOTIFICATION = 'notifications/dou/event';

export const EVENT_STREAM_CAPACITY = 500;

export interface StreamEvent {
    stream: EventStream;
    seq: number;
    at: number;
    profile?: string;
    data: unknown;
}

export interface StreamGap {
    stream: EventStream;
    profile?: string;
    gap: { from: number; to: number };
}

export interface EventSink {
    write(line: string): boolean;
    onDrain(listener: () => void): void;
}

export interface Subscription {
    streams(): EventStream[];
    add(streams: readonly EventStream[]): void;
    remove(streams: readonly EventStream[]): void;
    includeOwn(on: boolean): void;
    includesOwn(): boolean;
    hold(): void;
    follow(rooms: ReadonlyMap<string, number>, replayed: readonly ReplayedLine[]): void;
    isClosed(): boolean;
    close(): void;
}

export interface ReplayedLine {
    roomId: string;
    data: unknown;
}

export interface EntryMeta {
    roomId?: string;
    own?: boolean;
    chatNo?: number;
}

export interface StreamReplay {
    stream: EventStream;
    at: number;
    profile?: string;
    replay: true;
    data: unknown;
}

export interface EventStreams {
    publish(stream: EventStream, data: unknown, meta?: EntryMeta): void;
    subscribe(sink: EventSink, streams: readonly EventStream[]): Subscription;
    latest(): Record<EventStream, number>;
    subscribers(): number;
}

export interface EventStreamsOptions {
    isRoomAllowed: (roomId: string) => boolean;
    profile?: string;
    capacity?: number;
    now?: () => number;
}

interface Entry {
    seq: number;
    at: number;
    data: unknown;
    roomId?: string;
    own?: boolean;
    chatNo?: number;
}

interface Buffer {
    entries: Entry[];
    seq: number;
}

interface Subscriber {
    sink: EventSink;
    next: Map<EventStream, number>;
    waiting: boolean;
    closed: boolean;
    own: boolean;
    held: boolean;
    rooms: Map<string, number> | null;
    replayed: Array<{ roomId: string; line: string }>;
}

export const createEventStreams = (options: EventStreamsOptions): EventStreams => {
    const capacity = options.capacity ?? EVENT_STREAM_CAPACITY;
    const now = options.now ?? Date.now;
    const profile = options.profile ? { profile: options.profile } : {};
    const buffers = new Map<EventStream, Buffer>(EVENT_STREAMS.map(stream => [stream, { entries: [], seq: 0 }]));
    const subscribers = new Set<Subscriber>();

    const bufferOf = (stream: EventStream): Buffer => buffers.get(stream) as Buffer;

    const lineOf = (stream: EventStream, entry: Entry): string =>
        JSON.stringify({
            jsonrpc: '2.0',
            method: EVENT_NOTIFICATION,
            params: { stream, seq: entry.seq, at: entry.at, ...profile, data: entry.data } satisfies StreamEvent,
        });

    const gapLine = (stream: EventStream, from: number, to: number): string =>
        JSON.stringify({
            jsonrpc: '2.0',
            method: EVENT_NOTIFICATION,
            params: { stream, ...profile, gap: { from, to } } satisfies StreamGap,
        });

    const nextLine = (stream: EventStream, subscriber: Subscriber): string | null => {
        const buffer = bufferOf(stream);
        for (;;) {
            const next = subscriber.next.get(stream);
            if (next === undefined || next > buffer.seq) return null;
            const oldest = buffer.entries[0]?.seq ?? buffer.seq + 1;
            if (next < oldest) {
                subscriber.next.set(stream, oldest);
                return gapLine(stream, next, oldest - 1);
            }
            const entry = buffer.entries[next - oldest];
            subscriber.next.set(stream, next + 1);
            if (entry.roomId !== undefined && !options.isRoomAllowed(entry.roomId)) continue;
            if (entry.own && !subscriber.own) continue;
            if (entry.roomId !== undefined && subscriber.rooms) {
                const head = subscriber.rooms.get(entry.roomId);
                if (head === undefined || (entry.chatNo !== undefined && entry.chatNo <= head)) continue;
            }
            return lineOf(stream, entry);
        }
    };

    const replayLine = (data: unknown): string =>
        JSON.stringify({
            jsonrpc: '2.0',
            method: EVENT_NOTIFICATION,
            params: { stream: 'rooms', at: now(), ...profile, replay: true, data } satisfies StreamReplay,
        });

    const wait = (subscriber: Subscriber): void => {
        subscriber.waiting = true;
        subscriber.sink.onDrain(() => {
            subscriber.waiting = false;
            deliver(subscriber);
        });
    };

    const deliver = (subscriber: Subscriber): void => {
        if (subscriber.waiting || subscriber.closed) return;
        while (!subscriber.held && subscriber.replayed.length > 0) {
            const next = subscriber.replayed.shift();
            if (!next || !options.isRoomAllowed(next.roomId)) continue;
            if (!subscriber.sink.write(next.line)) {
                wait(subscriber);
                return;
            }
        }
        for (const stream of [...subscriber.next.keys()]) {
            if (stream === 'rooms' && subscriber.held) continue;
            for (let line = nextLine(stream, subscriber); line !== null; line = nextLine(stream, subscriber)) {
                if (subscriber.closed) return;
                if (!subscriber.sink.write(line)) {
                    wait(subscriber);
                    return;
                }
            }
        }
    };

    return {
        publish(stream, data, meta = {}) {
            const { roomId, own, chatNo } = meta;
            const buffer = bufferOf(stream);
            buffer.seq += 1;
            buffer.entries.push({
                seq: buffer.seq,
                at: now(),
                data,
                ...(roomId !== undefined ? { roomId } : {}),
                ...(own ? { own } : {}),
                ...(chatNo !== undefined ? { chatNo } : {}),
            });
            if (buffer.entries.length > capacity) buffer.entries.splice(0, buffer.entries.length - capacity);
            for (const subscriber of [...subscribers]) {
                if (subscriber.next.has(stream)) deliver(subscriber);
            }
        },
        subscribe(sink, streams) {
            const subscriber: Subscriber = {
                sink,
                next: new Map(),
                waiting: false,
                closed: false,
                own: false,
                held: false,
                rooms: null,
                replayed: [],
            };
            const add = (more: readonly EventStream[]): void => {
                for (const stream of more) {
                    if (!subscriber.next.has(stream)) subscriber.next.set(stream, bufferOf(stream).seq + 1);
                }
            };
            add(streams);
            subscribers.add(subscriber);
            return {
                streams: () => [...subscriber.next.keys()],
                add,
                remove(less) {
                    for (const stream of less) subscriber.next.delete(stream);
                    if (less.includes('rooms')) subscriber.replayed = [];
                },
                includeOwn(on) {
                    subscriber.own = on;
                },
                includesOwn: () => subscriber.own,
                hold() {
                    subscriber.held = true;
                },
                follow(rooms, replayed) {
                    subscriber.rooms = new Map(rooms);
                    subscriber.replayed = replayed.map(({ roomId, data }) => ({ roomId, line: replayLine(data) }));
                    subscriber.held = false;
                    deliver(subscriber);
                },
                isClosed: () => subscriber.closed,
                close() {
                    subscriber.closed = true;
                    subscribers.delete(subscriber);
                },
            };
        },
        latest: () =>
            Object.fromEntries(EVENT_STREAMS.map(stream => [stream, bufferOf(stream).seq])) as Record<
                EventStream,
                number
            >,
        subscribers: () => subscribers.size,
    };
};
