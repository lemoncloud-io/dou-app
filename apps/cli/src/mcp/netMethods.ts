import { AgentToolError } from '@chatic/agent-tools';

import type { EngineNet } from '../net/engineNet';
import type { RpcMethod } from './server';

export const NET_GET = 'dou/net/get';
export const NET_SET = 'dou/net/set';
export const SOCKET_EVENTS = 'dou/socket/events';

export const SOCKET_EVENTS_MAX_WAIT_MS = 60_000;
export const SOCKET_EVENTS_DEFAULT_LIMIT = 100;
export const SOCKET_EVENTS_MAX_LIMIT = 500;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const wholeNumber = (params: Record<string, unknown>, key: string, fallback: number, min: number, max: number) => {
    const value = params[key];
    if (value === undefined) return fallback;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min) {
        throw new AgentToolError('bad_params', `${key} must be a whole number of at least ${min}`);
    }
    return Math.min(value, max);
};

export const netMethods = ({ net, socketEvents }: EngineNet): Record<string, RpcMethod> => ({
    [NET_GET]: async () => net.state(),
    [NET_SET]: async params => net.set(params),
    [SOCKET_EVENTS]: async input => {
        const params = isRecord(input) ? input : {};
        const cursor = wholeNumber(params, 'cursor', 0, 0, Number.MAX_SAFE_INTEGER);
        const limit = wholeNumber(params, 'limit', SOCKET_EVENTS_DEFAULT_LIMIT, 1, SOCKET_EVENTS_MAX_LIMIT);
        const timeoutMs = wholeNumber(params, 'timeoutMs', 0, 0, SOCKET_EVENTS_MAX_WAIT_MS);
        const page = await socketEvents.wait({ cursor, limit }, timeoutMs);
        return { ...page, latest: socketEvents.latest() };
    },
});
