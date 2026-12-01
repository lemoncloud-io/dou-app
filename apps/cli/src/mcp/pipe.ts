import { existsSync, readFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import type { Socket } from 'node:net';
import type { Readable, Writable } from 'node:stream';

import { endpointFile } from './paths';

export const PIPE_WAIT_MS = 15_000;
export const NOT_RUNNING_WAIT_MS = 3_000;
const RETRY_EVERY_MS = 250;

export const notRunning = (profile: string): string => `DoU is not running for ${profile}. Run: dou start`;

const unreachable = (profile: string, error: string): string =>
    `cannot reach the DoU MCP server of ${profile}: ${error}. Run: dou start`;

const target = (file: string): string => (process.platform === 'win32' ? readFileSync(file, 'utf8').trim() : file);

const connectOnce = (file: string): Promise<Socket> =>
    new Promise((resolve, reject) => {
        let socket: Socket;
        try {
            socket = createConnection(target(file));
        } catch (error) {
            reject(error);
            return;
        }
        socket.once('connect', () => {
            socket.removeAllListeners('error');
            resolve(socket);
        });
        socket.once('error', reject);
    });

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

const oneLine = (error: unknown): string =>
    (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim();

export type Reach = { socket: Socket } | { failed: string };

export const reachMcp = async (profile: string, waitMs: number): Promise<Reach> => {
    const file = endpointFile(profile, 'mcp');
    const deadline = Date.now() + waitMs;
    let last: unknown = new Error('no socket');
    for (;;) {
        if (existsSync(file)) {
            try {
                return { socket: await connectOnce(file) };
            } catch (error) {
                last = error;
            }
        }
        if (Date.now() >= deadline) {
            return { failed: existsSync(file) ? unreachable(profile, oneLine(last)) : notRunning(profile) };
        }
        await pause(RETRY_EVERY_MS);
    }
};

export const bridgeMcp = (socket: Socket, input: Readable, output: Writable): Promise<number> =>
    new Promise(resolve => {
        let done = false;
        const finish = (code: number): void => {
            if (done) return;
            done = true;
            input.unpipe(socket);
            socket.destroy();
            if (output.destroyed || output.writableEnded) resolve(code);
            else output.write('', () => resolve(code));
        };
        input.once('error', () => finish(1));
        output.once('error', () => finish(0));
        input.pipe(socket);
        socket.pipe(output, { end: false });
        socket.once('end', () => finish(0));
        socket.once('close', () => finish(0));
        socket.once('error', () => finish(1));
    });
