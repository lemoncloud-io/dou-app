import { EVENT_NOTIFICATION, createEventStreams } from './eventStreams';
import type { EventSink } from './eventStreams';

const sink = (room = Infinity) => {
    const lines: Record<string, unknown>[] = [];
    const drains: (() => void)[] = [];
    let space = room;
    const value: EventSink & { lines: typeof lines; drain(more?: number): void; params(): Record<string, unknown>[] } =
        {
            lines,
            write(line) {
                lines.push(JSON.parse(line));
                space -= 1;
                return space > 0;
            },
            onDrain(listener) {
                drains.push(listener);
            },
            drain(more = Infinity) {
                space = more;
                drains.splice(0).forEach(listener => listener());
            },
            params: () => lines.map(line => line['params'] as Record<string, unknown>),
        };
    return value;
};

describe('event streams', () => {
    it('sends each new event of a chosen stream with its own monotonic seq', () => {
        const streams = createEventStreams({ isRoomAllowed: () => true, profile: 'dev-3', now: () => 7 });
        streams.publish('socket', { kind: 'in' });
        const out = sink();
        streams.subscribe(out, ['socket', 'rooms']);
        streams.publish('socket', { kind: 'out' });
        streams.publish('rooms', { text: 'a' }, 'r1');
        streams.publish('state', { state: 'open' });
        streams.publish('socket', { kind: 'in' });
        expect(out.lines.every(line => line['method'] === EVENT_NOTIFICATION)).toBe(true);
        expect(out.params()).toEqual([
            { stream: 'socket', seq: 2, at: 7, profile: 'dev-3', data: { kind: 'out' } },
            { stream: 'rooms', seq: 1, at: 7, profile: 'dev-3', data: { text: 'a' } },
            { stream: 'socket', seq: 3, at: 7, profile: 'dev-3', data: { kind: 'in' } },
        ]);
        expect(streams.latest()).toEqual({ rooms: 1, socket: 3, state: 1 });
    });

    it('holds lines while the sink is full and catches up after it drains', () => {
        const streams = createEventStreams({ isRoomAllowed: () => true });
        const out = sink(1);
        streams.subscribe(out, ['socket']);
        streams.publish('socket', 1);
        streams.publish('socket', 2);
        streams.publish('socket', 3);
        expect(out.params().map(event => event['seq'])).toEqual([1]);
        out.drain();
        expect(out.params().map(event => event['seq'])).toEqual([1, 2, 3]);
    });

    it('sends a gap notice for the entries that left the buffer while the subscriber was behind', () => {
        const streams = createEventStreams({ isRoomAllowed: () => true, capacity: 3 });
        const out = sink(1);
        streams.subscribe(out, ['socket']);
        for (let index = 1; index <= 8; index += 1) streams.publish('socket', index);
        out.drain();
        expect(out.params()).toEqual([
            expect.objectContaining({ seq: 1 }),
            { stream: 'socket', gap: { from: 2, to: 5 } },
            expect.objectContaining({ seq: 6 }),
            expect.objectContaining({ seq: 7 }),
            expect.objectContaining({ seq: 8 }),
        ]);
    });

    it('checks the room at delivery, so a room made unreadable while lines waited is not sent', () => {
        const allowed = new Set(['r1', 'r2']);
        const streams = createEventStreams({ isRoomAllowed: room => allowed.has(room) });
        const out = sink(1);
        streams.subscribe(out, ['rooms']);
        streams.publish('rooms', 'a', 'r1');
        streams.publish('rooms', 'b', 'r2');
        streams.publish('rooms', 'c', 'r1');
        allowed.delete('r2');
        out.drain();
        expect(out.params().map(event => event['data'])).toEqual(['a', 'c']);
    });

    it('stops sending after close and after a stream is removed', () => {
        const streams = createEventStreams({ isRoomAllowed: () => true });
        const out = sink();
        const subscription = streams.subscribe(out, ['socket', 'state']);
        subscription.remove(['state']);
        streams.publish('state', 1);
        streams.publish('socket', 1);
        subscription.close();
        streams.publish('socket', 2);
        expect(out.params().map(event => [event['stream'], event['seq']])).toEqual([['socket', 1]]);
        expect(streams.subscribers()).toBe(0);
    });
});
