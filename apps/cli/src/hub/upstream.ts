import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import type { Socket } from 'node:net';

import { AgentToolError } from '@chatic/agent-tools';

import { endpointFile, resolveEndpoint } from '../mcp/paths';

export interface RpcError {
    code: number;
    message: string;
    data?: unknown;
}

export interface Upstream {
    readonly dir: string;
    request(method: string, params?: unknown, timeoutMs?: number): Promise<unknown>;
    initialized(): Promise<Record<string, unknown>>;
    close(): void;
    readonly closed: boolean;
}

export type OnNotification = (dir: string, message: Record<string, unknown>) => void;

const REQUEST_TIMEOUT_MS = 90_000;
const PROBE_TIMEOUT_MS = 1_000;

export const socketExists = (dir: string): boolean => existsSync(endpointFile(dir, 'mcp'));

export class UpstreamFailure extends AgentToolError {
    constructor(dir: string, message: string) {
        super('engine_unavailable', `The DoU engine of ${dir} did not answer: ${message}`);
    }
}

const connect = (dir: string): Promise<Socket> =>
    new Promise((resolve, reject) => {
        let path: string;
        try {
            path = resolveEndpoint(dir, 'mcp');
        } catch (error) {
            reject(error);
            return;
        }
        const socket = createConnection(path);
        socket.once('connect', () => {
            socket.removeAllListeners('error');
            resolve(socket);
        });
        socket.once('error', reject);
    });

export const engineAlive = async (dir: string): Promise<boolean> => {
    if (!socketExists(dir)) return false;
    try {
        const socket = await Promise.race([
            connect(dir),
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), PROBE_TIMEOUT_MS)),
        ]);
        socket.destroy();
        return true;
    } catch {
        return false;
    }
};

export const openUpstream = async (
    dir: string,
    onNotification: OnNotification,
    clientInfo: { name: string; version: string }
): Promise<Upstream> => {
    let socket: Socket;
    try {
        socket = await connect(dir);
    } catch (error) {
        throw new UpstreamFailure(dir, error instanceof Error ? error.message : String(error));
    }
    let next = 1;
    let buffer = '';
    let closed = false;
    const pending = new Map<
        number,
        { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout | undefined }
    >();

    const fail = (reason: string): void => {
        closed = true;
        for (const [id, waiter] of pending) {
            clearTimeout(waiter.timer);
            waiter.reject(new UpstreamFailure(dir, reason));
            pending.delete(id);
        }
    };

    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
        buffer += chunk;
        let end = buffer.indexOf('\n');
        while (end >= 0) {
            const line = buffer.slice(0, end).trim();
            buffer = buffer.slice(end + 1);
            end = buffer.indexOf('\n');
            if (!line) continue;
            let message: Record<string, unknown>;
            try {
                message = JSON.parse(line) as Record<string, unknown>;
            } catch {
                continue;
            }
            if (typeof message.id === 'number' && pending.has(message.id)) {
                const waiter = pending.get(message.id);
                pending.delete(message.id);
                if (!waiter) continue;
                clearTimeout(waiter.timer);
                const error = message.error as RpcError | undefined;
                if (error) {
                    const data = error.data as { code?: unknown } | undefined;
                    waiter.reject(
                        new AgentToolError(typeof data?.code === 'string' ? data.code : 'engine_error', error.message)
                    );
                } else waiter.resolve(message.result);
            } else if (typeof message.method === 'string' && !('id' in message)) {
                onNotification(dir, message);
            }
        }
    });
    socket.on('close', () => fail('the connection closed'));
    socket.on('error', error => fail(error.message));

    const send = (payload: Record<string, unknown>): void => {
        socket.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
    };

    const request = (method: string, params: unknown = {}, timeoutMs = REQUEST_TIMEOUT_MS): Promise<unknown> => {
        if (closed) return Promise.reject(new UpstreamFailure(dir, 'the connection closed'));
        const id = next++;
        return new Promise((resolve, reject) => {
            const timer =
                timeoutMs > 0
                    ? setTimeout(() => {
                          pending.delete(id);
                          reject(new UpstreamFailure(dir, `${method} timed out`));
                      }, timeoutMs)
                    : undefined;
            pending.set(id, { resolve, reject, timer });
            send({ id, method, params });
        });
    };

    const ready = request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo }, 15_000).then(
        result => {
            send({ method: 'notifications/initialized' });
            return (result ?? {}) as Record<string, unknown>;
        }
    );
    ready.catch(() => undefined);

    return {
        dir,
        request,
        initialized: () => ready,
        close: () => {
            closed = true;
            socket.destroy();
        },
        get closed() {
            return closed;
        },
    };
};
