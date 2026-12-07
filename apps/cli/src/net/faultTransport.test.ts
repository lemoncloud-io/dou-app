import fc from 'fast-check';

import { SOCKET_EVENT_FIELDS, createSocketEventLog } from '@chatic/agent-tools';
import type { SocketEvent } from '@chatic/agent-tools';
import type { TransportPort } from '@chatic/ports';

import { faultTransport } from './faultTransport';
import { MAX_PARSED_FRAME } from './socketFrames';
import { createNetSwitch } from './netSwitch';

type Listener = (event?: unknown) => void;

class FakeSocket {
    readyState = 0;
    sent: string[] = [];
    closedWith: [number | undefined, string | undefined] | null = null;
    private listeners = new Map<string, Set<Listener>>();

    constructor(readonly url: string) {}

    send(data: string) {
        this.sent.push(data);
    }

    close(code?: number, reason?: string) {
        this.closedWith = [code, reason];
        this.serverClose(code ?? 1000);
    }

    addEventListener(type: string, listener: Listener) {
        const bucket = this.listeners.get(type) ?? new Set<Listener>();
        bucket.add(listener);
        this.listeners.set(type, bucket);
    }

    removeEventListener(type: string, listener: Listener) {
        this.listeners.get(type)?.delete(listener);
    }

    serverOpen() {
        this.readyState = 1;
        this.emit('open', { type: 'open' });
    }

    serverMessage(message: unknown) {
        this.emit('message', { data: JSON.stringify(message) });
    }

    serverRaw(data: string) {
        this.emit('message', { data });
    }

    serverClose(code: number) {
        if (this.readyState === 3) return;
        this.readyState = 3;
        this.emit('close', { code, reason: '', wasClean: true });
    }

    private emit(type: string, event: unknown) {
        [...(this.listeners.get(type) ?? [])].forEach(listener => listener(event));
    }
}

const setup = ({ allowed = true, throwing = false } = {}) => {
    let clock = 1000;
    const timers: { at: number; run: () => void }[] = [];
    const sockets: FakeSocket[] = [];
    const base: TransportPort = {
        online: { read: () => true, subscribe: () => () => undefined },
        device: () => ({ appPlatform: 'node' }),
        createSocket: ({ url }) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
        },
    };
    const net = createNetSwitch({ allowed });
    const log = createSocketEventLog({ now: () => clock });
    const transport = faultTransport(base, {
        net,
        log: throwing
            ? {
                  record: () => {
                      throw new Error('log broke');
                  },
              }
            : log,
        now: () => clock,
        schedule: (run, ms) => void timers.push({ at: clock + ms, run }),
    });
    const advance = (ms: number) => {
        clock += ms;
        timers
            .filter(timer => timer.at <= clock)
            .sort((a, b) => a.at - b.at)
            .forEach(timer => {
                timers.splice(timers.indexOf(timer), 1);
                timer.run();
            });
    };
    const entries = (): SocketEvent[] => log.read({ cursor: 0, limit: 500 }).entries;
    const strip = (entry: SocketEvent) => {
        const { seq: _seq, at: _at, ...rest } = entry;
        return rest;
    };
    return { transport, net, sockets, advance, entries, strip, tick: (ms: number) => (clock += ms) };
};

const URL_WITH_TOKEN = 'wss://relay.example.test/v1?token=secret-token';

const listen = (socket: ReturnType<TransportPort['createSocket']>) => {
    const seen: string[] = [];
    for (const type of ['open', 'close', 'error', 'message'] as const) {
        socket.addEventListener(type, (event?: unknown) => {
            const code = (event as { code?: number } | undefined)?.code;
            seen.push(type === 'close' ? `close:${code}` : type);
        });
    }
    return seen;
};

describe('the fault transport', () => {
    it('passes a socket through and records its states and frames without bodies or the URL query', () => {
        const { transport, sockets, entries, strip, tick } = setup();
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        const seen = listen(socket);
        sockets[0].serverOpen();
        socket.send(JSON.stringify({ type: 'chat.send', mid: 'm1', data: { channelId: 'r1', content: 'hello' } }));
        tick(40);
        sockets[0].serverMessage({ type: 'chat.send:ok', mid: 'm1', data: { content: 'hello' } });
        sockets[0].serverMessage({ type: 'chat.read:error', mid: 'zz', errorCode: 400, error: 'bad' });
        sockets[0].serverClose(1001);
        expect(sockets[0].sent).toHaveLength(1);
        expect(seen).toEqual(['open', 'message', 'message', 'close:1001']);
        expect(entries().map(strip)).toEqual([
            { kind: 'state', socket: 1, host: 'relay.example.test', state: 'connecting' },
            { kind: 'state', socket: 1, host: 'relay.example.test', state: 'open' },
            { kind: 'out', socket: 1, type: 'chat.send', roomId: 'r1' },
            { kind: 'in', socket: 1, type: 'chat.send:ok', roomId: 'r1', ms: 40 },
            { kind: 'in', socket: 1, type: 'chat.read:error', errorCode: 400 },
            { kind: 'state', socket: 1, host: 'relay.example.test', state: 'closed', reason: 'server', code: 1001 },
        ]);
        expect(JSON.stringify(entries())).not.toMatch(/hello|secret|bad/);
    });

    it('closes the live socket when going offline and fails reconnects until it is back on', () => {
        const { transport, net, sockets, advance, entries, strip } = setup();
        const first = transport.createSocket({ url: URL_WITH_TOKEN });
        const seen = listen(first);
        sockets[0].serverOpen();
        expect(transport.online.read()).toBe(true);
        net.set({ offline: true });
        expect(transport.online.read()).toBe(false);
        expect(seen).toEqual(['open', 'error', 'close:1006']);
        expect(first.readyState).toBe(3);
        expect(sockets[0].closedWith).toEqual([1000, 'offline']);
        expect(() => first.send('{}')).toThrow('503');

        const retry = transport.createSocket({ url: URL_WITH_TOKEN });
        const retrySeen = listen(retry);
        advance(0);
        expect(sockets).toHaveLength(1);
        expect(retrySeen).toEqual(['error', 'close:1006']);
        expect(retry.readyState).toBe(3);

        net.set({ offline: false });
        transport.createSocket({ url: URL_WITH_TOKEN });
        sockets[1].serverOpen();
        expect(entries().map(strip)).toEqual([
            expect.objectContaining({ socket: 1, state: 'connecting' }),
            expect.objectContaining({ socket: 1, state: 'open' }),
            expect.objectContaining({ socket: 1, state: 'closed', reason: 'offline', code: 1006 }),
            expect.objectContaining({ socket: 2, state: 'reconnecting' }),
            expect.objectContaining({ socket: 2, state: 'closed', reason: 'offline', code: 1006 }),
            expect.objectContaining({ socket: 3, state: 'reconnecting' }),
            expect.objectContaining({ socket: 3, state: 'open' }),
        ]);
    });

    it('drops the live socket now with an abnormal close and lets the next one connect', () => {
        const { transport, net, sockets, entries } = setup();
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        const seen = listen(socket);
        sockets[0].serverOpen();
        expect(net.set({ dropSocket: true }).dropped).toBe(1);
        expect(seen).toEqual(['open', 'error', 'close:1006']);
        expect(entries().at(-1)).toMatchObject({ state: 'closed', reason: 'dropped', code: 1006 });
        transport.createSocket({ url: URL_WITH_TOKEN });
        expect(sockets).toHaveLength(2);
    });

    it('records a client close as client and a close before open as failed', () => {
        const { transport, sockets, entries } = setup();
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        sockets[0].serverOpen();
        socket.close(1000, 'bye');
        transport.createSocket({ url: URL_WITH_TOKEN });
        sockets[1].serverClose(1006);
        const closes = entries().filter(entry => entry.state === 'closed');
        expect(closes.map(entry => entry.reason)).toEqual(['client', 'failed']);
    });

    it('delays each outgoing frame by the latency and keeps their order', () => {
        const { transport, net, sockets, advance } = setup();
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        sockets[0].serverOpen();
        net.set({ latencyMs: 100 });
        socket.send('{"type":"a"}');
        advance(50);
        net.set({ latencyMs: 0 });
        socket.send('{"type":"b"}');
        expect(sockets[0].sent).toEqual([]);
        advance(49);
        expect(sockets[0].sent).toEqual([]);
        advance(1);
        expect(sockets[0].sent).toEqual(['{"type":"a"}', '{"type":"b"}']);
        socket.send('{"type":"c"}');
        expect(sockets[0].sent).toHaveLength(3);
    });

    it('records nothing but the allowed fields for any frame', () => {
        const allowed = new Set<string>(SOCKET_EVENT_FIELDS);
        fc.assert(
            fc.property(
                fc.record({
                    type: fc.oneof(fc.constantFrom('chat.send', 'chat.send:ok', 'x:error'), fc.string()),
                    mid: fc.option(fc.string(), { nil: undefined }),
                    data: fc.anything(),
                    error: fc.string(),
                    errorCode: fc.anything(),
                }),
                fc.string({ minLength: 12 }).map(text => `body-${text}`),
                (message, secret) => {
                    const { transport, sockets, entries } = setup();
                    const socket = transport.createSocket({ url: URL_WITH_TOKEN });
                    sockets[0].serverOpen();
                    const withBody = { ...message, data: { content: secret, text: secret, name: secret } };
                    socket.send(JSON.stringify(withBody));
                    sockets[0].serverMessage(withBody);
                    sockets[0].serverRaw(secret);
                    for (const entry of entries()) {
                        expect(Object.keys(entry).every(key => allowed.has(key))).toBe(true);
                        expect(JSON.stringify(entry)).not.toContain('body-');
                    }
                }
            )
        );
    });

    it('names the room of channel frames by data.id and of replies by their request', () => {
        const { transport, sockets, entries } = setup();
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        sockets[0].serverOpen();
        socket.send(JSON.stringify({ type: 'channel.get', mid: 'g1', data: { id: 'r7' } }));
        sockets[0].serverMessage({ type: 'channel.get:ok', mid: 'g1', data: { id: 'r7', title: 'secret title' } });
        sockets[0].serverMessage({ type: 'channel.updated', data: { id: 'r8', title: 'secret title' } });
        sockets[0].serverMessage({ type: 'user.get:ok', data: { id: 'u1', name: 'secret name' } });
        expect(
            entries()
                .slice(2)
                .map(entry => [entry.type, entry.roomId])
        ).toEqual([
            ['channel.get', 'r7'],
            ['channel.get:ok', 'r7'],
            ['channel.updated', 'r8'],
            ['user.get:ok', undefined],
        ]);
        expect(JSON.stringify(entries())).not.toContain('secret');
    });

    it('reads only the type and request id from the head of a frame over the size cap', () => {
        const { transport, sockets, entries, tick } = setup();
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        sockets[0].serverOpen();
        socket.send(JSON.stringify({ type: 'chat.feed', mid: 'f1', data: { channelId: 'r1' } }));
        tick(5);
        const big = JSON.stringify({ type: 'chat.feed:ok', mid: 'f1', data: { list: 'x'.repeat(MAX_PARSED_FRAME) } });
        sockets[0].serverRaw(big);
        expect(entries().at(-1)).toMatchObject({ kind: 'in', type: 'chat.feed:ok', roomId: 'r1', ms: 5 });
    });

    it('delivers every frame and state change even when the log throws', () => {
        const { transport, sockets } = setup({ throwing: true });
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        const seen = listen(socket);
        sockets[0].serverOpen();
        socket.send('{"type":"chat.send"}');
        sockets[0].serverMessage({ type: 'chat.send:ok' });
        sockets[0].serverClose(1000);
        expect(sockets[0].sent).toEqual(['{"type":"chat.send"}']);
        expect(seen).toEqual(['open', 'message', 'close:1000']);
    });

    it('closes only after the frames queued under latency have gone', () => {
        const { transport, net, sockets, advance } = setup();
        const socket = transport.createSocket({ url: URL_WITH_TOKEN });
        sockets[0].serverOpen();
        net.set({ latencyMs: 100 });
        socket.send('{"type":"last"}');
        socket.close(1000, 'bye');
        expect(sockets[0].closedWith).toBeNull();
        advance(100);
        expect(sockets[0].sent).toEqual(['{"type":"last"}']);
        expect(sockets[0].closedWith).toEqual([1000, 'bye']);
    });
});
