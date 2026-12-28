import fc from 'fast-check';

import { allowsRoom, parseSettings } from '@chatic/agent-tools';
import type { Settings } from '@chatic/agent-tools';

import { createEventStreams } from './eventStreams';
import type { EventSink } from './eventStreams';

const ROOMS = ['r1', 'r2', 'r3', 'r4'];

type Step =
    | { op: 'allow'; rooms: string[] }
    | { op: 'message'; room: string }
    | { op: 'socket' }
    | { op: 'block'; room: number }
    | { op: 'drain'; room: number };

const step: fc.Arbitrary<Step> = fc.oneof(
    fc.record({
        op: fc.constant('allow' as const),
        rooms: fc.subarray([...ROOMS, '*']),
    }),
    fc.record({ op: fc.constant('message' as const), room: fc.constantFrom(...ROOMS) }),
    fc.record({ op: fc.constant('socket' as const) }),
    fc.record({ op: fc.constant('block' as const), room: fc.integer({ min: 0, max: 3 }) }),
    fc.record({ op: fc.constant('drain' as const), room: fc.integer({ min: 1, max: 5 }) })
);

describe('event streams, for any interleaving of settings changes and messages', () => {
    it('never delivers a rooms event outside allowRooms, seq only grows, and each socket seq is sent or in a gap', () => {
        fc.assert(
            fc.property(fc.array(step, { maxLength: 80 }), fc.integer({ min: 1, max: 6 }), (steps, capacity) => {
                let settings: Settings = parseSettings({ allowRooms: [] });
                const streams = createEventStreams({
                    isRoomAllowed: room => allowsRoom(settings, room),
                    capacity,
                });
                const delivered: { stream: string; seq?: number; room?: string; allowed: boolean }[] = [];
                let space = Infinity;
                let socketSent = 0;
                const gaps: { from: number; to: number }[] = [];
                const drains: (() => void)[] = [];
                const out: EventSink = {
                    write(line) {
                        const params = JSON.parse(line).params as Record<string, unknown>;
                        const gap = params['gap'] as { from: number; to: number } | undefined;
                        if (gap && params['stream'] === 'socket') gaps.push(gap);
                        const data = params['data'] as { roomId?: string } | undefined;
                        const room = data?.roomId;
                        delivered.push({
                            stream: String(params['stream']),
                            ...(typeof params['seq'] === 'number' ? { seq: params['seq'] } : {}),
                            ...(room !== undefined ? { room } : {}),
                            allowed: room === undefined || allowsRoom(settings, room),
                        });
                        space -= 1;
                        return space > 0;
                    },
                    onDrain(listener) {
                        drains.push(listener);
                    },
                };
                streams.subscribe(out, ['rooms', 'socket']);
                for (const next of steps) {
                    if (next.op === 'allow') settings = parseSettings({ allowRooms: next.rooms });
                    else if (next.op === 'message') {
                        streams.publish('rooms', { roomId: next.room }, { roomId: next.room });
                    } else if (next.op === 'socket') {
                        socketSent += 1;
                        streams.publish('socket', { kind: 'in' });
                    } else if (next.op === 'block') space = next.room;
                    else {
                        space = next.room;
                        drains.splice(0).forEach(listener => listener());
                    }
                }
                space = Infinity;
                drains.splice(0).forEach(listener => listener());
                expect(delivered.filter(entry => entry.stream === 'rooms' && !entry.allowed)).toEqual([]);
                const accounted = new Set(delivered.filter(entry => entry.stream === 'socket').map(entry => entry.seq));
                for (const gap of gaps) {
                    for (let seq = gap.from; seq <= gap.to; seq += 1) accounted.add(seq);
                }
                for (let seq = 1; seq <= socketSent; seq += 1) expect(accounted.has(seq)).toBe(true);
                for (const stream of ['rooms', 'socket']) {
                    const seqs = delivered
                        .filter(entry => entry.stream === stream && entry.seq !== undefined)
                        .map(entry => entry.seq as number);
                    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
                    expect(new Set(seqs).size).toBe(seqs.length);
                }
            }),
            { numRuns: 300 }
        );
    });
});
