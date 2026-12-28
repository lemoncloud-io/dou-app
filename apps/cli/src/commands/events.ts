import type { Socket } from 'node:net';
import type { Writable } from 'node:stream';

import type { CliIo } from '../cli';
import type { ServiceHost } from '../service/host';
import { EVENTS_SUBSCRIBE } from '../mcp/eventMethods';
import type { RoomStart } from '../mcp/eventMethods';
import { EVENT_NOTIFICATION } from '../mcp/eventStreams';
import type { EventStream } from '../mcp/eventStreams';
import type { Stage } from '../stage/presets';
import { reachEngine } from './mcp';

export interface EventsOptions {
    io: CliIo;
    host: ServiceHost;
    output: Writable;
    profile: string;
    stage: Stage;
    streams: EventStream[];
    own?: boolean;
    follow?: RoomStart[];
    json: boolean;
    signal?: AbortSignal;
    waitMs?: number;
    connect?: () => Promise<Socket | null>;
}

const MAX_LINE = 4 * 1024 * 1024;
const SUBSCRIBE_ID = 1;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isControl = (code: number): boolean => code < 0x20 || (code >= 0x7f && code <= 0x9f);

const plain = (value: unknown): string =>
    Array.from(String(value), char => (isControl(char.codePointAt(0) ?? 0) ? ' ' : char)).join('');

export const roomStartOf = (value: string): RoomStart | null => {
    const at = value.lastIndexOf('=');
    if (at < 0) return value ? { roomId: value } : null;
    const after = value.slice(at + 1);
    if (at === 0 || !/^\d+$/.test(after)) return null;
    return { roomId: value.slice(0, at), after: Number(after) };
};

const request = (params: object): string =>
    JSON.stringify({ jsonrpc: '2.0', id: SUBSCRIBE_ID, method: EVENTS_SUBSCRIBE, params });

const isReady = (params: Record<string, unknown>): boolean => {
    const data = isRecord(params.data) ? params.data : {};
    const status = isRecord(data.status) ? data.status : {};
    return params.stream === 'rooms' && data.kind === 'status' && status.state === 'ready' && !status.channelId;
};

const textOf = (params: Record<string, unknown>): string => {
    const { stream, gap, data } = params;
    const seq = params.replay === true ? 'replay' : params.seq;
    if (isRecord(gap)) return `${String(stream)} gap ${String(gap.from)}-${String(gap.to)}`;
    const record = isRecord(data) ? data : {};
    const message = isRecord(record.message) ? record.message : undefined;
    if (message) {
        return `${String(stream)} #${String(seq)} ${plain(record.roomId)} ${plain(message.ownerName)}: ${plain(message.content)}`;
    }
    if (isRecord(record.gap)) {
        const { from, to, reason } = record.gap;
        return `${String(stream)} #${String(seq)} ${plain(record.roomId)} not delivered ${plain(from)}-${plain(to)} ${plain(reason)}`;
    }
    if (isRecord(record.status)) {
        const { state, reason, channelId, scope } = record.status;
        const cloud = isRecord(scope) ? scope.cloudId : undefined;
        const fields = [state, reason, channelId, cloud].filter(value => value !== undefined).map(plain);
        return `${String(stream)} #${String(seq)} status ${fields.join(' ')}`;
    }
    const fields = ['kind', 'state', 'reason', 'type', 'roomId']
        .map(key => record[key])
        .filter(value => value !== undefined)
        .map(plain);
    return `${String(stream)} #${String(seq)} ${fields.join(' ')}`;
};

export const eventsCommand = async (options: EventsOptions): Promise<number> => {
    const { io, output, streams, json, signal } = options;
    const follow = options.follow ?? [];
    const params = {
        streams,
        ...(options.own ? { own: true } : {}),
        ...(follow.length > 0 ? { follow } : {}),
    };
    if (signal?.aborted) return 0;
    const connect =
        options.connect ??
        (() =>
            reachEngine({
                io,
                host: options.host,
                profile: options.profile,
                stage: options.stage,
                ...(options.waitMs !== undefined ? { waitMs: options.waitMs } : {}),
            }));
    const socket = await connect();
    if (!socket) return 1;
    if (signal?.aborted) {
        socket.destroy();
        return 0;
    }
    return new Promise(resolve => {
        let buffer = '';
        let done = false;
        let subscribed = false;
        let draining = false;
        let again: RoomStart[] = [];
        const finish = (code: number, message?: string): void => {
            if (done) return;
            done = true;
            signal?.removeEventListener('abort', onAbort);
            if (message) io.err(message);
            socket.destroy();
            resolve(code);
        };
        const onAbort = (): void => finish(0);
        signal?.addEventListener('abort', onAbort, { once: true });
        const emit = (line: string): void => {
            if (output.destroyed || output.writableEnded) {
                finish(0);
                return;
            }
            if (!output.write(`${line}\n`) && !draining) {
                draining = true;
                socket.pause();
                output.once('drain', () => {
                    draining = false;
                    socket.resume();
                });
            }
        };
        const handle = (line: string): void => {
            let message: unknown;
            try {
                message = JSON.parse(line);
            } catch {
                return;
            }
            if (!isRecord(message)) return;
            if (message.id === SUBSCRIBE_ID) {
                const error = isRecord(message.error) ? message.error : undefined;
                if (error) {
                    finish(1, `subscribe failed: ${String(error.message)}`);
                    return;
                }
                subscribed = true;
                const result = isRecord(message.result) ? message.result : {};
                if (options.own && result.own !== true) {
                    io.err('the running engine does not send own messages; restart it to use --own');
                }
                const followed = Array.isArray(result.followed) ? result.followed.filter(isRecord) : undefined;
                if (follow.length > 0 && !followed) {
                    finish(1, 'the running engine does not follow chosen rooms; restart it to use --follow');
                    return;
                }
                const refused = (followed ?? []).filter(room => room.head === null);
                const waiting = refused.filter(room => room.reason === 'not-ready').map(room => room.roomId);
                again = follow.filter(start => waiting.includes(start.roomId));
                if (again.length > 0) {
                    io.err(`waiting for the engine to list its rooms: ${waiting.map(plain).join(', ')}`);
                }
                for (const room of refused.filter(one => one.reason !== 'not-ready')) {
                    const why =
                        room.reason === 'not-readable' ? 'this profile may not read it' : 'not a room of this cloud';
                    io.err(`not following ${plain(room.roomId)}: ${why}`);
                }
                return;
            }
            if (message.method !== EVENT_NOTIFICATION || !isRecord(message.params)) return;
            if (again.length > 0 && isReady(message.params)) {
                const retried = follow.map(start =>
                    again.some(one => one.roomId === start.roomId) ? start : { roomId: start.roomId }
                );
                again = [];
                socket.write(`${request({ ...params, follow: retried })}\n`);
            }
            emit(json ? JSON.stringify(message.params) : textOf(message.params));
        };
        output.once('error', () => finish(0));
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string) => {
            buffer += chunk;
            if (buffer.length > MAX_LINE && !buffer.includes('\n')) {
                finish(1, 'the engine sent a line that is too long');
                return;
            }
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
                if (done) return;
                if (line.trim()) handle(line);
            }
        });
        socket.once('error', error => finish(1, `the engine connection failed: ${error.message}`));
        socket.once('close', () =>
            finish(1, subscribed ? 'the engine closed the connection' : 'the engine closed before subscribing')
        );
        socket.write(`${request(params)}\n`);
    });
};
