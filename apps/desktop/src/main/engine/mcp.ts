import { createConnection } from 'node:net';
import { StringDecoder } from 'node:string_decoder';

import type { MenuItemConstructorOptions } from 'electron';

export const ENGINE_REQUEST_TIMEOUT_MS = 30_000;

const MAX_ANSWER_BYTES = 1024 * 1024;

const NOT_RUNNING = new Set(['ENOENT', 'ECONNREFUSED']);

export const engineMcpProgram = (electronPath: string, pipePath: string): string[] => [
    '/usr/bin/env',
    'ELECTRON_RUN_AS_NODE=1',
    electronPath,
    pipePath,
];

const quoted = (arg: string): string => (/^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, "'\\''")}'`);

export const claudeAddCommand = (name: string, argv: readonly string[]): string =>
    ['claude', 'mcp', 'add', '--scope', 'user', name, '--', ...argv].map(quoted).join(' ');

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export type EngineRequest = (socketPath: string, method: string, params: unknown) => Promise<unknown>;

const failure = (message: string, code: string | undefined): Error => Object.assign(new Error(message), { code });

const errorCode = (error: Record<string, unknown>): string | undefined => {
    const data = error['data'];
    if (isRecord(data) && typeof data['code'] === 'string') return data['code'];
    return error['code'] === -32601 ? 'unknown_method' : undefined;
};

let registering: Promise<unknown> = Promise.resolve();

export const serially = <T>(task: () => Promise<T>): Promise<T> => {
    const run = registering.then(task, task);
    registering = run.catch(() => undefined);
    return run;
};

export const engineRequest = (
    socketPath: string,
    method: string,
    params: unknown,
    timeoutMs = ENGINE_REQUEST_TIMEOUT_MS
): Promise<unknown> =>
    new Promise((resolve, reject) => {
        const socket = createConnection(socketPath);
        const decoder = new StringDecoder('utf8');
        let buffer = '';
        let settled = false;
        const settle = (finish: () => void): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            socket.destroy();
            finish();
        };
        const timer = setTimeout(
            () => settle(() => reject(new Error('The DoU engine did not answer in time.'))),
            timeoutMs
        );
        socket.once('error', (error: NodeJS.ErrnoException) =>
            settle(() =>
                reject(
                    NOT_RUNNING.has(error.code ?? '')
                        ? failure('The DoU engine is not running. Open DoU and sign in first.', 'not_running')
                        : failure(`The DoU engine could not be reached (${error.code ?? error.message}).`, undefined)
                )
            )
        );
        socket.once('connect', () => socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`));
        socket.on('data', chunk => {
            buffer += decoder.write(chunk);
            if (buffer.length > MAX_ANSWER_BYTES) {
                settle(() => reject(new Error('The DoU engine answered more than it should.')));
                return;
            }
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
                let message: unknown;
                try {
                    message = JSON.parse(line);
                } catch {
                    continue;
                }
                if (!isRecord(message) || message['id'] !== 1) continue;
                const error = message['error'];
                if (isRecord(error)) {
                    const text = typeof error['message'] === 'string' ? error['message'] : 'The DoU engine refused.';
                    settle(() => reject(failure(text, errorCode(error))));
                } else settle(() => resolve(message['result']));
                return;
            }
        });
        socket.once('close', () =>
            settle(() => reject(failure('The DoU engine closed the connection before it answered.', 'not_running')))
        );
    });

export interface ClaudeTrayDeps {
    socketPath: string;
    request?: EngineRequest;
    ask(message: string, detail: string): Promise<boolean>;
    tell(message: string, detail?: string): void;
    copy(text: string): void;
}

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

const connectClaudeCode = async ({ socketPath, request = engineRequest, ask, tell }: ClaudeTrayDeps) => {
    try {
        const add = (replace: boolean) =>
            serially(() => request(socketPath, 'dou/register/add', { target: 'claude-code', replace }));
        let result = await add(false);
        if (isRecord(result) && Array.isArray(result['conflict'])) {
            const others = result['conflict'].map(String).join('\n');
            if (!(await ask('Another DoU profile is registered in Claude Code under this name. Replace it?', others))) {
                return;
            }
            result = await add(true);
        }
        const name = isRecord(result) && typeof result['name'] === 'string' ? result['name'] : 'dou';
        const permissions = isRecord(result) ? result['permissionsFailed'] : undefined;
        tell(
            `Claude Code can use DoU as the MCP server "${name}".`,
            typeof permissions === 'string' ? permissions : 'Start a new Claude Code session to use it.'
        );
    } catch (error) {
        tell('Claude Code was not connected.', textOf(error));
    }
};

const copyClaudeCommand = async ({ socketPath, request = engineRequest, tell, copy }: ClaudeTrayDeps) => {
    try {
        const list = await request(socketPath, 'dou/register/list', {});
        const name = isRecord(list) && typeof list['name'] === 'string' ? list['name'] : null;
        const argv = isRecord(list) && Array.isArray(list['argv']) ? list['argv'].map(String) : null;
        if (!name || !argv) throw new Error('The DoU engine did not say how to run it.');
        copy(claudeAddCommand(name, argv));
    } catch (error) {
        tell('The Claude Code command was not copied.', textOf(error));
    }
};

export const claudeTrayItems = (deps: ClaudeTrayDeps): MenuItemConstructorOptions[] => {
    let running: Promise<void> | null = null;
    const once = (action: (deps: ClaudeTrayDeps) => Promise<void>) => (): Promise<void> => {
        running ??= action(deps).finally(() => {
            running = null;
        });
        return running;
    };
    return [
        { label: 'Connect Claude Code', click: once(connectClaudeCode) },
        { label: 'Copy Claude Code command', click: once(copyClaudeCommand) },
    ];
};
