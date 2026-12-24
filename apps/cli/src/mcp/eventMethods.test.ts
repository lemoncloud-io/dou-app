import { mkdtempSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createSocketEventLog } from '@chatic/agent-tools';
import type { AgentEvent } from '@chatic/agent-tools';

import { EVENTS_SUBSCRIBE, EVENTS_UNSUBSCRIBE, eventMethods, feedEventStreams, streamsOf } from './eventMethods';
import { createEventStreams } from './eventStreams';
import type { EventStreams } from './eventStreams';
import { createMcpHandler } from './server';
import { listenMcp } from './socket';
import type { McpListener } from './socket';

const posix = process.platform === 'win32' ? describe.skip : describe;

const client = (path: string) => {
    const socket = createConnection(path);
    const lines: Record<string, unknown>[] = [];
    let buffer = '';
    const waiters: (() => void)[] = [];
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
        buffer += chunk;
        const parts = buffer.split('\n');
        buffer = parts.pop() ?? '';
        parts.filter(Boolean).forEach(line => lines.push(JSON.parse(line)));
        waiters.splice(0).forEach(wake => wake());
    });
    const until = async (done: (seen: Record<string, unknown>[]) => boolean) => {
        while (!done(lines)) await new Promise<void>(resolve => waiters.push(resolve));
        return lines;
    };
    const call = async (id: number, method: string, params: object = {}) => {
        socket.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
        const seen = await until(all => all.some(line => line['id'] === id));
        return seen.find(line => line['id'] === id) as Record<string, unknown>;
    };
    const events = () =>
        lines.filter(line => line['method'] === 'notifications/dou/event').map(line => line['params']) as Record<
            string,
            unknown
        >[];
    return { socket, call, until, events };
};

const tick = () => new Promise(resolve => setTimeout(resolve, 20));

describe('streamsOf', () => {
    it('takes a streams list or stream flags, and every stream when neither is given', () => {
        expect(streamsOf({ streams: ['rooms', 'rooms', 'state'] })).toEqual(['rooms', 'state']);
        expect(streamsOf({ socket: true })).toEqual(['socket']);
        expect(streamsOf(undefined)).toEqual(['rooms', 'socket', 'state']);
        expect(() => streamsOf({ streams: ['reactions'] })).toThrow(/streams must be/);
        expect(() => streamsOf({ streams: [] })).toThrow(/streams must be/);
    });
});

describe('feedEventStreams', () => {
    it('publishes room events and socket records, and state records on the state stream too', () => {
        const streams = createEventStreams({ isRoomAllowed: () => true });
        const published: [string, unknown, string | undefined, boolean | undefined][] = [];
        const spy: EventStreams = {
            ...streams,
            publish: (stream, data, room, own) => published.push([stream, data, room, own]),
        };
        let emit: (event: AgentEvent) => void = () => undefined;
        const socketEvents = createSocketEventLog({ now: () => 5 });
        const stop = feedEventStreams(spy, {
            agent: {
                onEvent: listener => {
                    emit = listener;
                    return () => (emit = () => undefined);
                },
            },
            socketEvents,
        });
        const message = {
            id: 'm1',
            channelId: 'r1',
            chatNo: 1,
            ownerId: 'u2',
            ownerName: 'Ping',
            content: 'hi',
            parentId: null,
            mention: { userIds: [], all: false },
            createdAt: 1,
        };
        emit({ seq: 1, kind: 'room', message: { ...message, kinds: ['room'] } });
        const gap = { channelId: 'r1', from: 2, to: 70, reason: 'capped' as const };
        emit({ seq: 2, kind: 'gap', gap });
        emit({ seq: 3, kind: 'room', message: { ...message, kinds: ['room'] }, own: true });
        const scope = { cloudId: 'c1', userId: 'u1' };
        emit({ seq: 4, kind: 'status', status: { state: 'disconnected', scope } });
        const left = { state: 'invalidated' as const, scope, reason: 'room-left' as const, channelId: 'r1' };
        emit({ seq: 5, kind: 'status', status: left });
        emit({ seq: 6, kind: 'room', message: { ...message, kinds: ['room'] }, cloudId: 'c1' });
        socketEvents.record({ kind: 'state', socket: 1, state: 'open' });
        socketEvents.record({ kind: 'in', socket: 1, type: 'chat.feed' });
        stop();
        socketEvents.record({ kind: 'in', socket: 1, type: 'chat.feed' });
        expect(published).toEqual([
            ['rooms', { roomId: 'r1', kinds: ['room'], message }, 'r1', undefined],
            ['rooms', { roomId: 'r1', kind: 'gap', gap }, 'r1', undefined],
            ['rooms', { roomId: 'r1', kinds: ['room'], own: true, message }, 'r1', true],
            ['rooms', { kind: 'status', status: { state: 'disconnected', scope } }, undefined, undefined],
            ['rooms', { roomId: 'r1', kind: 'status', status: left }, 'r1', undefined],
            ['rooms', { roomId: 'r1', kinds: ['room'], cloudId: 'c1', message }, 'r1', undefined],
            ['socket', { seq: 1, at: 5, kind: 'state', socket: 1, state: 'open' }, undefined],
            ['state', { seq: 1, at: 5, kind: 'state', socket: 1, state: 'open' }, undefined],
            ['socket', { seq: 2, at: 5, kind: 'in', socket: 1, type: 'chat.feed' }, undefined],
        ]);
    });
});

posix('dou/events/subscribe on the engine socket', () => {
    let profile: string;
    let listener: McpListener;
    let streams: EventStreams;

    beforeEach(async () => {
        profile = mkdtempSync(join(tmpdir(), 'dou-events-'));
        streams = createEventStreams({ isRoomAllowed: room => room !== 'hidden', profile: 'p' });
        listener = await listenMcp(
            profile,
            createMcpHandler({ tools: [], name: 'dou', version: 't', methods: eventMethods(streams) })
        );
    });
    afterEach(async () => {
        await listener.close();
        rmSync(profile, { recursive: true, force: true });
    });

    it('sends my own messages only to a connection that asked for them', async () => {
        const plain = client(join(profile, 'mcp.sock'));
        const asking = client(join(profile, 'mcp.sock'));
        await plain.call(1, EVENTS_SUBSCRIBE, { streams: ['rooms'] });
        await asking.call(1, EVENTS_SUBSCRIBE, { streams: ['rooms'], own: true });
        streams.publish('rooms', { roomId: 'r1', own: true }, 'r1', true);
        streams.publish('rooms', { roomId: 'r1' }, 'r1');
        await asking.until(() => asking.events().length >= 2);
        await plain.until(() => plain.events().length >= 1);
        expect(asking.events().map(event => event['seq'])).toEqual([1, 2]);
        expect(plain.events().map(event => event['seq'])).toEqual([2]);
    });

    it('keeps own on a second subscribe that does not name it, and turns it off when told to', async () => {
        const one = client(join(profile, 'mcp.sock'));
        const first = await one.call(1, EVENTS_SUBSCRIBE, { streams: ['rooms'], own: true });
        expect(first['result']).toMatchObject({ own: true });
        const second = await one.call(2, EVENTS_SUBSCRIBE, { streams: ['socket'] });
        expect(second['result']).toMatchObject({ streams: ['rooms', 'socket'], own: true });
        streams.publish('rooms', { roomId: 'r1', own: true }, 'r1', true);
        await one.until(() => one.events().length >= 1);
        const third = await one.call(3, EVENTS_SUBSCRIBE, { streams: ['rooms'], own: false });
        expect(third['result']).toMatchObject({ own: false });
        streams.publish('rooms', { roomId: 'r1', own: true }, 'r1', true);
        streams.publish('rooms', { roomId: 'r1' }, 'r1');
        await one.until(() => one.events().length >= 2);
        expect(one.events().map(event => event['seq'])).toEqual([1, 3]);
    });

    it('pushes events after subscribing and stops after unsubscribing', async () => {
        const one = client(join(profile, 'mcp.sock'));
        const answer = await one.call(1, EVENTS_SUBSCRIBE, { streams: ['rooms'] });
        expect(answer['result']).toEqual({
            streams: ['rooms'],
            latest: { rooms: 0, socket: 0, state: 0 },
            own: false,
        });
        streams.publish('rooms', { roomId: 'r1' }, 'r1');
        streams.publish('rooms', { roomId: 'hidden' }, 'hidden');
        streams.publish('socket', { kind: 'in' });
        streams.publish('rooms', { roomId: 'r2' }, 'r2');
        await one.until(() => one.events().length >= 2);
        expect(one.events().map(event => [event['seq'], event['data']])).toEqual([
            [1, { roomId: 'r1' }],
            [3, { roomId: 'r2' }],
        ]);
        const after = await one.call(2, EVENTS_UNSUBSCRIBE, {});
        expect(after['result']).toMatchObject({ streams: [] });
        streams.publish('rooms', { roomId: 'r1' }, 'r1');
        await tick();
        expect(one.events()).toHaveLength(2);
        expect(streams.subscribers()).toBe(0);
        one.socket.destroy();
    });

    it('adds streams on a second subscribe and drops one stream on a partial unsubscribe', async () => {
        const one = client(join(profile, 'mcp.sock'));
        await one.call(1, EVENTS_SUBSCRIBE, { streams: ['socket'] });
        const both = await one.call(2, EVENTS_SUBSCRIBE, { streams: ['state'] });
        expect(both['result']).toMatchObject({ streams: ['socket', 'state'] });
        const left = await one.call(3, EVENTS_UNSUBSCRIBE, { streams: ['socket'] });
        expect(left['result']).toMatchObject({ streams: ['state'] });
        streams.publish('socket', 1);
        streams.publish('state', 2);
        await one.until(() => one.events().length >= 1);
        await tick();
        expect(one.events()).toEqual([{ stream: 'state', seq: 1, at: expect.any(Number), profile: 'p', data: 2 }]);
        one.socket.destroy();
    });

    it('rejects an unknown stream', async () => {
        const one = client(join(profile, 'mcp.sock'));
        const answer = await one.call(1, EVENTS_SUBSCRIBE, { streams: ['reactions'] });
        expect(answer['error']).toMatchObject({ data: { code: 'bad_params' } });
        one.socket.destroy();
    });

    it('unsubscribes when the client closes the socket', async () => {
        const one = client(join(profile, 'mcp.sock'));
        await one.call(1, EVENTS_SUBSCRIBE, {});
        expect(streams.subscribers()).toBe(1);
        one.socket.destroy();
        await tick();
        expect(streams.subscribers()).toBe(0);
        streams.publish('socket', 1);
    });

    it('tells a reader that stopped reading which entries it lost, then carries on in order', async () => {
        const one = client(join(profile, 'mcp.sock'));
        await one.call(1, EVENTS_SUBSCRIBE, { streams: ['socket'] });
        one.socket.pause();
        const padding = 'x'.repeat(4096);
        for (let index = 0; index < 2000; index += 1) streams.publish('socket', { index, padding });
        await tick();
        one.socket.resume();
        await one.until(() => one.events().some(event => event['seq'] === 2000));
        const seen = one.events();
        const gaps = seen.filter(event => event['gap']);
        expect(gaps.length).toBeGreaterThan(0);
        let expected = 1;
        for (const event of seen) {
            const gap = event['gap'] as { from: number; to: number } | undefined;
            if (gap) {
                expect(gap.from).toBe(expected);
                expected = gap.to + 1;
            } else {
                expect(event['seq']).toBe(expected);
                expected += 1;
            }
        }
        expect(expected).toBe(2001);
        one.socket.destroy();
    });
});
