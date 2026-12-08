import { StringDecoder } from 'node:string_decoder';

export const RUNTIME_METHOD = 'dou/runtime';
export const RUNTIME_PUSH = 'dou/runtime/push';
export const PUSHED_TYPES = ['OnRuntimeEvent', 'OnRuntimeSessionChanged'] as const;

export type PushedType = (typeof PUSHED_TYPES)[number];

const UNKNOWN_METHOD = -32601;
export const MAX_REQUEST_BYTES = 1024 * 1024;
const WATCH_ID = 0;

export interface LinkStream {
    readonly destroyed?: boolean;
    write(chunk: string): boolean;
    on(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
    on(event: 'close', listener: () => void): unknown;
    on(event: 'error', listener: (error: Error) => void): unknown;
    destroy(): void;
}

export type LinkOutcome =
    | { ok: true; reply: unknown }
    | { ok: false; code: 'NOT_FOUND' | 'RUNTIME_FAILED' | 'RUNTIME_STARTING' | 'TIMEOUT'; message: string };

export interface RuntimeLinkOptions {
    onPush: (type: PushedType, data: unknown) => void;
    onClose?: () => void;
    timeoutMs?: number;
}

export interface RuntimeLink {
    forward(type: string, data: unknown): Promise<LinkOutcome>;
    close(): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const GONE: LinkOutcome = { ok: false, code: 'RUNTIME_STARTING', message: 'The dou engine is starting.' };

export const createRuntimeLink = (
    stream: LinkStream,
    { onPush, onClose, timeoutMs = 30_000 }: RuntimeLinkOptions
): RuntimeLink => {
    let next = WATCH_ID + 1;
    let open = true;
    let buffered = '';
    const decoder = new StringDecoder('utf8');
    const pending = new Map<number, (outcome: LinkOutcome) => void>();

    const send = (id: number, params: unknown): boolean => {
        if (!open || stream.destroyed) return false;
        stream.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: RUNTIME_METHOD, params })}\n`);
        return true;
    };

    const take = (line: string): void => {
        let message: unknown;
        try {
            message = JSON.parse(line);
        } catch {
            return;
        }
        if (!isRecord(message)) return;
        if (typeof message['id'] === 'number') {
            const id = message['id'];
            if (id === WATCH_ID) return;
            const settle = pending.get(id);
            pending.delete(id);
            if (!settle) return;
            const error = message['error'];
            if (isRecord(error)) {
                settle(
                    error['code'] === UNKNOWN_METHOD
                        ? { ok: false, code: 'NOT_FOUND', message: 'The dou engine cannot share its session.' }
                        : { ok: false, code: 'RUNTIME_FAILED', message: String(error['message'] ?? 'failed') }
                );
                return;
            }
            settle({ ok: true, reply: message['result'] });
            return;
        }
        const params = message['params'];
        if (message['method'] !== RUNTIME_PUSH || !isRecord(params)) return;
        const type = params['type'];
        if (PUSHED_TYPES.includes(type as PushedType)) onPush(type as PushedType, params['data']);
    };

    const end = (): void => {
        if (!open) return;
        open = false;
        pending.forEach(settle => settle(GONE));
        pending.clear();
        onClose?.();
    };

    stream.on('data', chunk => {
        buffered += typeof chunk === 'string' ? chunk : decoder.write(chunk);
        let newline = buffered.indexOf('\n');
        while (newline >= 0) {
            const line = buffered.slice(0, newline).trim();
            buffered = buffered.slice(newline + 1);
            if (line) take(line);
            newline = buffered.indexOf('\n');
        }
    });
    stream.on('close', end);
    stream.on('error', end);
    send(WATCH_ID, { watch: true });

    return {
        forward: (type, data) =>
            new Promise<LinkOutcome>(resolve => {
                const id = next;
                next += 1;
                const timer = setTimeout(() => {
                    if (!pending.delete(id)) return;
                    resolve({ ok: false, code: 'TIMEOUT', message: 'The dou engine did not answer in time.' });
                }, timeoutMs);
                pending.set(id, outcome => {
                    clearTimeout(timer);
                    resolve(outcome);
                });
                const params = { type, data: data ?? {} };
                if (Buffer.byteLength(JSON.stringify(params)) > MAX_REQUEST_BYTES - 1024) {
                    pending.delete(id);
                    clearTimeout(timer);
                    resolve({
                        ok: false,
                        code: 'RUNTIME_FAILED',
                        message: 'The request is too large for the dou engine.',
                    });
                    return;
                }
                if (!send(id, params)) {
                    pending.delete(id);
                    clearTimeout(timer);
                    resolve(GONE);
                }
            }),
        close: () => {
            end();
            stream.destroy();
        },
    };
};
