import { mkdtempSync, rmSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Server, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import type { ServiceHost } from '../service/host';
import { eventsCommand } from './events';

const posix = process.platform === 'win32' ? describe.skip : describe;

const notice = (params: object): string =>
    `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/dou/event', params })}\n`;

posix('dou events', () => {
    let dir: string;
    let server: Server;
    let engine: Socket | undefined;
    let requests: Record<string, unknown>[];
    let answer: (request: Record<string, unknown>, socket: Socket) => void;

    beforeEach(async () => {
        dir = mkdtempSync(join(tmpdir(), 'dou-events-cmd-'));
        requests = [];
        answer = (request, socket) =>
            socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request['id'], result: { streams: [] } })}\n`);
        server = createServer(socket => {
            engine = socket;
            socket.setEncoding('utf8');
            socket.on('data', (chunk: string) => {
                for (const line of chunk.split('\n').filter(Boolean)) {
                    const request = JSON.parse(line) as Record<string, unknown>;
                    requests.push(request);
                    answer(request, socket);
                }
            });
        });
        await new Promise<void>(resolve => server.listen(join(dir, 'e.sock'), resolve));
    });
    afterEach(async () => {
        engine?.destroy();
        await new Promise(resolve => server.close(resolve));
        rmSync(dir, { recursive: true, force: true });
    });

    const run = (json: boolean, signal?: AbortSignal, own = false) => {
        const output = new PassThrough();
        let text = '';
        output.on('data', chunk => (text += String(chunk)));
        const errors: string[] = [];
        const done = eventsCommand({
            io: { out: () => undefined, err: line => errors.push(line) },
            host: {} as ServiceHost,
            output,
            profile: dir,
            stage: 'dev',
            streams: ['rooms', 'socket'],
            ...(own ? { own } : {}),
            json,
            ...(signal ? { signal } : {}),
            connect: async () => createConnection(join(dir, 'e.sock')),
        });
        return { done, text: () => text, errors };
    };

    const until = async (test: () => boolean) => {
        for (let tries = 0; tries < 200 && !test(); tries += 1) await new Promise(r => setTimeout(r, 5));
    };

    it('asks for its own messages only with the own option', async () => {
        const stop = new AbortController();
        const cli = run(true, stop.signal, true);
        await until(() => engine !== undefined && requests.length === 1);
        expect(requests[0]).toMatchObject({ params: { streams: ['rooms', 'socket'], own: true } });
        engine?.write(`${JSON.stringify({ jsonrpc: '2.0', id: requests[0]['id'], result: { streams: [] } })}\n`);
        await until(() => cli.errors.length === 1);
        expect(cli.errors[0]).toContain('--own');
        stop.abort();
        expect(await cli.done).toBe(0);
    });

    it('subscribes to the chosen streams and writes one JSON line per event until stopped', async () => {
        const stop = new AbortController();
        const cli = run(true, stop.signal);
        await until(() => engine !== undefined && requests.length === 1);
        expect(requests[0]).toMatchObject({ method: 'dou/events/subscribe', params: { streams: ['rooms', 'socket'] } });
        engine?.write(notice({ stream: 'socket', seq: 1, at: 2, data: { kind: 'in' } }));
        engine?.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/claude/channel', params: {} })}\n`);
        engine?.write(notice({ stream: 'socket', gap: { from: 2, to: 4 } }));
        await until(() => cli.text().split('\n').filter(Boolean).length === 2);
        stop.abort();
        expect(await cli.done).toBe(0);
        expect(
            cli
                .text()
                .split('\n')
                .filter(Boolean)
                .map(line => JSON.parse(line))
        ).toEqual([
            { stream: 'socket', seq: 1, at: 2, data: { kind: 'in' } },
            { stream: 'socket', gap: { from: 2, to: 4 } },
        ]);
    });

    it('writes a short text line per event without --json', async () => {
        const stop = new AbortController();
        const cli = run(false, stop.signal);
        await until(() => requests.length === 1);
        engine?.write(
            notice({
                stream: 'rooms',
                seq: 3,
                at: 1,
                data: { roomId: 'r1', message: { ownerName: 'Ping', content: 'hi' } },
            })
        );
        engine?.write(
            notice({
                stream: 'rooms',
                seq: 10,
                data: { roomId: 'r1', kind: 'gap', gap: { channelId: 'r1', from: 6, to: 75, reason: 'capped' } },
            })
        );
        engine?.write(notice({ stream: 'rooms', gap: { from: 4, to: 9 } }));
        const status = { state: 'invalidated', scope: { cloudId: 'c1', userId: 'u1' }, reason: 'cloud-changed' };
        engine?.write(notice({ stream: 'rooms', seq: 11, data: { kind: 'status', status } }));
        await until(() => cli.text().split('\n').filter(Boolean).length === 4);
        stop.abort();
        await cli.done;
        expect(cli.text()).toBe(
            [
                'rooms #3 r1 Ping: hi',
                'rooms #10 r1 not delivered 6-75 capped',
                'rooms gap 4-9',
                'rooms #11 status invalidated cloud-changed c1',
                '',
            ].join('\n')
        );
    });

    it('ends without subscribing when it was stopped while connecting', async () => {
        const stop = new AbortController();
        const output = new PassThrough();
        const done = eventsCommand({
            io: { out: () => undefined, err: () => undefined },
            host: {} as ServiceHost,
            output,
            profile: dir,
            stage: 'dev',
            streams: ['socket'],
            json: true,
            signal: stop.signal,
            connect: async () => {
                stop.abort();
                return createConnection(join(dir, 'e.sock'));
            },
        });
        expect(await done).toBe(0);
        await new Promise(r => setTimeout(r, 20));
        expect(requests).toEqual([]);
    });

    it("turns control characters of other people's text into spaces in text mode", async () => {
        const stop = new AbortController();
        const cli = run(false, stop.signal);
        await until(() => requests.length === 1);
        engine?.write(
            notice({
                stream: 'rooms',
                seq: 1,
                at: 1,
                data: { roomId: 'r1', message: { ownerName: 'P\u001b]0;x\u0007', content: 'a\nb' } },
            })
        );
        await until(() => cli.text().length > 0);
        stop.abort();
        await cli.done;
        expect(cli.text()).toBe('rooms #1 r1 P ]0;x : a b\n');
    });

    it('fails when the engine refuses the subscription or goes away', async () => {
        answer = (request, socket) =>
            socket.write(
                `${JSON.stringify({ jsonrpc: '2.0', id: request['id'], error: { code: -32601, message: 'unknown method dou/events/subscribe' } })}\n`
            );
        const refused = run(true);
        expect(await refused.done).toBe(1);
        expect(refused.errors).toEqual(['subscribe failed: unknown method dou/events/subscribe']);

        answer = () => undefined;
        const gone = run(true);
        await until(() => requests.length === 2);
        engine?.destroy();
        expect(await gone.done).toBe(1);
        expect(gone.errors).toEqual(['the engine closed before subscribing']);
    });
});
