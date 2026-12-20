import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Server, Socket } from 'node:net';

import { endpointFile } from './paths';
import type { McpHandler, RpcConnection } from './server';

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

export const CONCURRENT_METHODS: readonly string[] = ['dou/runtime', 'dou/socket/events'];

const runsConcurrently = (line: string): boolean => {
    if (!CONCURRENT_METHODS.some(method => line.includes(`"${method}"`))) return false;
    try {
        const message: unknown = JSON.parse(line);
        const method = typeof message === 'object' && message !== null && (message as { method?: unknown }).method;
        return typeof method === 'string' && CONCURRENT_METHODS.includes(method);
    } catch {
        return false;
    }
};

const connectionOf = (socket: Socket): RpcConnection & { close(): void } => {
    const closers = new Set<() => void>();
    return {
        push: line => {
            if (!socket.destroyed) socket.write(`${line}\n`);
        },
        write: line => socket.destroyed || socket.write(`${line}\n`),
        onDrain: listener => {
            socket.once('drain', listener);
        },
        onClose: listener => {
            closers.add(listener);
            return () => {
                closers.delete(listener);
            };
        },
        close: () => {
            const listeners = [...closers];
            closers.clear();
            listeners.forEach(listener => {
                try {
                    listener();
                } catch {
                    return;
                }
            });
        },
    };
};

const serveConnection = (socket: Socket, handler: McpHandler, onSession?: OnMcpSession): void => {
    let buffer = '';
    let chain = Promise.resolve();
    let release: (() => void) | undefined;
    const connection = connectionOf(socket);
    socket.setEncoding('utf8');
    socket.on('error', () => socket.destroy());
    socket.once('close', () => {
        release?.();
        connection.close();
    });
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
            const answerLine = async () => {
                const answer = await handler(line, connection).catch(() => undefined);
                if (answer !== undefined && !socket.destroyed) socket.write(`${answer}\n`);
            };
            if (runsConcurrently(line)) void answerLine();
            else chain = chain.then(answerLine);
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
    if (existsSync(file)) {
        const served = windows ? readFileSync(file, 'utf8').trim() : file;
        if (served && (await isAlive(served))) throw new Error(`another dou already serves ${file}`);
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
