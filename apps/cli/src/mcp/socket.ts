import { chmodSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Server, Socket } from 'node:net';

import { endpointFile } from './paths';
import type { McpHandler } from './server';

const MAX_LINE = 1024 * 1024;

export interface McpListener {
    close(): Promise<void>;
}

export type OnMcpSession = (send: (line: string) => void) => () => void;

const isAlive = (path: string): Promise<boolean> =>
    new Promise(resolve => {
        const probe = createConnection(path);
        probe.once('connect', () => {
            probe.destroy();
            resolve(true);
        });
        probe.once('error', () => resolve(false));
    });

const pipeName = (): string => `\\\\.\\pipe\\dou-mcp-${process.pid}-${Date.now().toString(36)}`;

const isInitialized = (line: string): boolean => {
    if (!line.includes('notifications/initialized')) return false;
    try {
        const message: unknown = JSON.parse(line);
        return (
            typeof message === 'object' &&
            message !== null &&
            (message as { method?: unknown }).method === 'notifications/initialized'
        );
    } catch {
        return false;
    }
};

const serveConnection = (socket: Socket, handler: McpHandler, onSession?: OnMcpSession): void => {
    let buffer = '';
    let chain = Promise.resolve();
    let release: (() => void) | undefined;
    socket.setEncoding('utf8');
    socket.on('error', () => socket.destroy());
    socket.once('close', () => release?.());
    socket.once('end', () => {
        void chain.then(() => socket.end());
    });
    socket.on('data', (chunk: string) => {
        buffer += chunk;
        if (buffer.length > MAX_LINE && !buffer.includes('\n')) {
            socket.destroy();
            return;
        }
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
            if (!line.trim()) continue;
            if (onSession && !release && isInitialized(line)) {
                release = onSession(push => {
                    if (!socket.destroyed) socket.write(`${push}\n`);
                });
            }
            chain = chain.then(async () => {
                const answer = await handler(line).catch(() => undefined);
                if (answer !== undefined && !socket.destroyed) socket.write(`${answer}\n`);
            });
        }
    });
};

const listen = (server: Server, target: string): Promise<void> =>
    new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(target, () => {
            server.off('error', reject);
            resolve();
        });
    });

export const MAX_SOCKET_PATH_BYTES = 103;

export const socketPathProblem = (file: string): string | null => {
    const bytes = Buffer.byteLength(file);
    return bytes > MAX_SOCKET_PATH_BYTES
        ? `${file} is ${bytes} bytes, longer than a socket path may be (${MAX_SOCKET_PATH_BYTES}). Use a shorter --profile.`
        : null;
};

export const listenMcp = async (
    profile: string,
    handler: McpHandler,
    onSession?: OnMcpSession
): Promise<McpListener> => {
    const file = endpointFile(profile, 'mcp');
    const windows = process.platform === 'win32';
    const tooLong = windows ? null : socketPathProblem(file);
    if (tooLong) throw new Error(tooLong);
    if (!windows && existsSync(file)) {
        if (await isAlive(file)) throw new Error(`another dou already serves ${file}`);
        rmSync(file, { force: true });
    }
    const sockets = new Set<Socket>();
    const server = createServer({ allowHalfOpen: true }, socket => {
        sockets.add(socket);
        socket.once('close', () => sockets.delete(socket));
        serveConnection(socket, handler, onSession);
    });
    if (windows) {
        const name = pipeName();
        await listen(server, name);
        writeFileSync(file, name);
    } else {
        await listen(server, file);
        chmodSync(file, 0o600);
    }
    return {
        close: () =>
            new Promise(resolve => {
                rmSync(file, { force: true });
                server.close(() => resolve());
                for (const socket of sockets) socket.destroy();
            }),
    };
};
