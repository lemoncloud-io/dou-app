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
    close(): void;
}

export interface EventStreams {
    publish(stream: EventStream, data: unknown, roomId?: string, own?: boolean): void;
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
            return lineOf(stream, entry);
        }
    };

    const deliver = (subscriber: Subscriber): void => {
        if (subscriber.waiting || subscriber.closed) return;
        for (const stream of [...subscriber.next.keys()]) {
            for (let line = nextLine(stream, subscriber); line !== null; line = nextLine(stream, subscriber)) {
                if (subscriber.closed) return;
                if (!subscriber.sink.write(line)) {
                    subscriber.waiting = true;
                    subscriber.sink.onDrain(() => {
                        subscriber.waiting = false;
                        deliver(subscriber);
                    });
                    return;
                }
            }
        }
    };

    return {
        publish(stream, data, roomId, own) {
            const buffer = bufferOf(stream);
            buffer.seq += 1;
            buffer.entries.push({
                seq: buffer.seq,
                at: now(),
                data,
                ...(roomId !== undefined ? { roomId } : {}),
                ...(own ? { own } : {}),
            });
            if (buffer.entries.length > capacity) buffer.entries.splice(0, buffer.entries.length - capacity);
            for (const subscriber of [...subscribers]) {
                if (subscriber.next.has(stream)) deliver(subscriber);
            }
        },
        subscribe(sink, streams) {
            const subscriber: Subscriber = { sink, next: new Map(), waiting: false, closed: false, own: false };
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
                },
                includeOwn(on) {
                    subscriber.own = on;
                },
                includesOwn: () => subscriber.own,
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
