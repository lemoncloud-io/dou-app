import { mkdtempSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createMcpHandler } from './server';
import type { RpcConnection } from './server';
import { listenMcp } from './socket';

const posix = process.platform === 'win32' ? describe.skip : describe;

const reader = (path: string) => {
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
    const until = async (count: number): Promise<Record<string, unknown>[]> => {
        while (lines.length < count) await new Promise<void>(resolve => waiters.push(resolve));
        return lines;
    };
    const send = (message: object) => socket.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    return { socket, send, until };
};

posix('the socket connection', () => {
    let profile: string;
    beforeEach(() => {
        profile = mkdtempSync(join(tmpdir(), 'dou-socket-'));
    });
    afterEach(() => rmSync(profile, { recursive: true, force: true }));

    it('answers a dou/runtime line while an earlier slow line still waits', async () => {
        let finishSlow: () => void = () => undefined;
        const handler = createMcpHandler({
            tools: [],
            name: 'dou',
            version: 't',
            methods: {
                'dou/slow': () => new Promise(resolve => (finishSlow = () => resolve('slow'))),
                'dou/runtime': async () => 'quick',
            },
        });
        const listener = await listenMcp(profile, handler);
        const client = reader(join(profile, 'mcp.sock'));
        client.send({ id: 1, method: 'dou/slow' });
        client.send({ id: 2, method: 'dou/runtime' });
        expect((await client.until(1))[0]).toMatchObject({ id: 2, result: 'quick' });
        finishSlow();
        expect((await client.until(2))[1]).toMatchObject({ id: 1, result: 'slow' });
        client.socket.destroy();
        await listener.close();
    });

    it('hands a method its connection, which pushes lines and tells it when the client leaves', async () => {
        let seen: RpcConnection | undefined;
        const closed = jest.fn();
        const handler = createMcpHandler({
            tools: [],
            name: 'dou',
            version: 't',
            methods: {
                'dou/runtime': async (_params, connection) => {
                    seen = connection;
                    connection?.onClose(closed);
                    connection?.push(JSON.stringify({ jsonrpc: '2.0', method: 'dou/runtime/push', params: {} }));
                    return 'ok';
                },
            },
        });
        const listener = await listenMcp(profile, handler);
        const client = reader(join(profile, 'mcp.sock'));
        client.send({ id: 1, method: 'dou/runtime' });
        const lines = await client.until(2);
        expect(lines).toEqual([
            { jsonrpc: '2.0', method: 'dou/runtime/push', params: {} },
            { jsonrpc: '2.0', id: 1, result: 'ok' },
        ]);
        expect(seen).toBeDefined();
        client.socket.destroy();
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(closed).toHaveBeenCalledTimes(1);
        await listener.close();
    });
});
