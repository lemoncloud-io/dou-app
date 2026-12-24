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
        streams.publish('rooms', { text: 'a' }, { roomId: 'r1' });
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
        streams.publish('rooms', 'a', { roomId: 'r1' });
        streams.publish('rooms', 'b', { roomId: 'r2' });
        streams.publish('rooms', 'c', { roomId: 'r1' });
        allowed.delete('r2');
        out.drain();
        expect(out.params().map(event => event['data'])).toEqual(['a', 'c']);
    });

    it('follows chosen rooms only: replayed lines first, then live lines above each room floor', () => {
        const streams = createEventStreams({ isRoomAllowed: () => true, profile: 'dev-3', now: () => 7 });
        const out = sink();
        const subscription = streams.subscribe(out, ['rooms', 'state']);
        subscription.hold();
        streams.publish('rooms', { roomId: 'r1', n: 5 }, { roomId: 'r1', chatNo: 5 });
        streams.publish('rooms', { roomId: 'r1', n: 6 }, { roomId: 'r1', chatNo: 6 });
        streams.publish('rooms', { roomId: 'r2', n: 1 }, { roomId: 'r2', chatNo: 1 });
        streams.publish('rooms', { kind: 'status' }, {});
        streams.publish('rooms', { roomId: 'r1', kind: 'gap' }, { roomId: 'r1', chatNo: 3 });
        streams.publish('rooms', { roomId: 'r3', n: 2 }, { roomId: 'r3', chatNo: 2 });
        streams.publish('state', { kind: 'state' });
        expect(out.params()).toEqual([{ stream: 'state', seq: 1, at: 7, profile: 'dev-3', data: { kind: 'state' } }]);
        subscription.follow(
            new Map([
                ['r1', 5],
                ['r3', 0],
            ]),
            [{ roomId: 'r1', data: { roomId: 'r1', n: 4 } }]
        );
        expect(out.params().slice(1)).toEqual([
            { stream: 'rooms', at: 7, profile: 'dev-3', replay: true, data: { roomId: 'r1', n: 4 } },
            { stream: 'rooms', seq: 2, at: 7, profile: 'dev-3', data: { roomId: 'r1', n: 6 } },
            { stream: 'rooms', seq: 4, at: 7, profile: 'dev-3', data: { kind: 'status' } },
            { stream: 'rooms', seq: 6, at: 7, profile: 'dev-3', data: { roomId: 'r3', n: 2 } },
        ]);
    });

    it('sends replayed lines through the same full-sink wait as live lines, and a second follow replaces the first', () => {
        const streams = createEventStreams({ isRoomAllowed: () => true });
        const out = sink(1);
        const subscription = streams.subscribe(out, ['rooms']);
        const line = (n: number) => ({ roomId: 'r1', data: { n } });
        const sent = () => out.params().map(one => (one['data'] as { n: number }).n);
        subscription.hold();
        streams.publish('rooms', { roomId: 'r1', n: 9 }, { roomId: 'r1', chatNo: 9 });
        subscription.follow(new Map([['r1', 5]]), [line(4), line(5)]);
        expect(sent()).toEqual([4]);
        subscription.hold();
        subscription.follow(new Map([['r1', 5]]), [line(6), line(7)]);
        out.drain();
        out.drain();
        out.drain();
        expect(sent()).toEqual([4, 6, 7, 9]);
    });

    it('drops a waiting replayed line when its room stopped being readable or rooms was removed', () => {
        let allowed = true;
        const streams = createEventStreams({ isRoomAllowed: () => allowed });
        const out = sink(1);
        const subscription = streams.subscribe(out, ['rooms', 'state']);
        const line = (n: number) => ({ roomId: 'r1', data: { n } });
        subscription.follow(new Map([['r1', 0]]), [line(1), line(2)]);
        allowed = false;
        out.drain(1);
        expect(out.params()).toHaveLength(1);
        allowed = true;
        subscription.follow(new Map([['r1', 0]]), [line(3), line(4)]);
        subscription.remove(['rooms']);
        out.drain(1);
        expect(out.params().map(one => (one['data'] as { n: number }).n)).toEqual([1, 3]);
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
