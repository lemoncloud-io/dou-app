import { createConnection } from 'node:net';

import { AgentToolError } from '@chatic/agent-tools';

import { resolveEndpoint } from './paths';

export type ShellCall = (method: string, params?: unknown, waitMs?: number) => Promise<unknown>;

const TIMEOUT_MS = 15_000;

const unavailable = (): AgentToolError =>
    new AgentToolError('shell_unavailable', 'The DoU shell is not running for this profile, so this tool cannot run.');

const AREA_HINT = 'The person allows areas in the Studio permission table; an agent cannot turn one on.';

const SHELL_CODES = [
    'not_allowed',
    'not_hosted',
    'unknown_key',
    'bad_value',
    'unavailable',
    'failed',
    'screen_changed',
];

const STUDIO_NOT_READY = 'This profile is not ready in DoU Studio yet; try again in a moment.';
const STUDIO_FAILED = 'The shell could not apply this; logs_tail with file shell has the details.';

const codedError = (error: {
    message?: string;
    data?: unknown;
}): { code: string; text: string; area?: string } | null => {
    const data = typeof error.data === 'object' && error.data !== null ? (error.data as Record<string, unknown>) : {};
    if (typeof data.code === 'string') {
        return {
            code: data.code,
            text: typeof data.message === 'string' ? data.message : (error.message ?? data.code),
            area: typeof data.area === 'string' ? data.area : undefined,
        };
    }
    const match = /^([a-z_]+): (.*)$/s.exec(error.message ?? '');
    if (!match || !SHELL_CODES.includes(match[1])) return null;
    return { code: match[1], text: match[2] };
};

export const shellError = (error: { message?: string; data?: unknown }): AgentToolError => {
    const coded = codedError(error);
    if (!coded) return new AgentToolError('shell_error', error.message ?? 'shell error');
    if (coded.code === 'unavailable') return new AgentToolError('studio_not_ready', STUDIO_NOT_READY);
    if (coded.code === 'failed') return new AgentToolError('studio_failed', STUDIO_FAILED);
    const where = coded.area ? ` (area: ${coded.area})` : '';
    const aboutArea = coded.area !== undefined || /^the agent may not /.test(coded.text);
    const hint = coded.code === 'not_allowed' && aboutArea ? ` ${AREA_HINT}` : '';
    return new AgentToolError(coded.code, `${coded.text}${where}.${hint}`);
};

export const shellLink =
    (profile: string, timeoutMs = TIMEOUT_MS): ShellCall =>
    (method, params = {}, waitMs = 0) =>
        new Promise((resolve, reject) => {
            let path: string;
            try {
                path = resolveEndpoint(profile, 'shell');
            } catch {
                return reject(unavailable());
            }
            const socket = createConnection(path);
            let buffer = '';
            let settled = false;
            const finish = (action: () => void): void => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                socket.destroy();
                action();
            };
            const timer = setTimeout(
                () => finish(() => reject(new AgentToolError('shell_timeout', `The shell did not answer ${method}.`))),
                timeoutMs + waitMs
            );
            socket.on('connect', () => socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`));
            socket.on('data', chunk => {
                buffer += chunk.toString('utf8');
                const end = buffer.indexOf('\n');
                if (end < 0) return;
                finish(() => {
                    try {
                        const answer = JSON.parse(buffer.slice(0, end)) as {
                            result?: unknown;
                            error?: { message?: string; data?: unknown };
                        };
                        if (answer.error) reject(shellError(answer.error));
                        else resolve(answer.result);
                    } catch {
                        reject(new AgentToolError('shell_error', 'The shell sent an answer that is not JSON.'));
                    }
                });
            });
            socket.on('error', () => finish(() => reject(unavailable())));
            socket.on('close', () => finish(() => reject(unavailable())));
        });
