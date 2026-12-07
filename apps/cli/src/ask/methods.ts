import { join } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';

import type { ActivityLog } from '../mcp/activity';
import type { RpcMethod } from '../mcp/server';
import { mcpCommandLine } from '../connect/claude';
import { defaultServiceHost } from '../service/host';
import type { ServiceHost } from '../service/host';
import { stableProgram } from '../service/launchd';
import type { Stage } from '../stage/presets';
import { ASK_KINDS } from './prompts';
import type { AskKind, AskTarget } from './prompts';
import { createAskRunner, isConversationId } from './runner';
import type { AskRequest, AskRunner, AskRunnerOptions } from './runner';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const badParams = (message: string): AgentToolError => new AgentToolError('bad_params', message);

const MAX_PROMPT = 8_000;

const optionalText = (params: Record<string, unknown>, key: string): string | undefined => {
    const value = params[key];
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string' || !value.trim()) throw badParams(`${key} must be a non-empty string`);
    return value;
};

const targetOf = (value: unknown): AskTarget | undefined => {
    if (value === undefined || value === null) return undefined;
    if (!isRecord(value)) throw badParams('target must be { roomId, threadId?, messageId? }');
    const roomId = optionalText(value, 'roomId');
    if (!roomId) throw badParams('target.roomId is required');
    const threadId = optionalText(value, 'threadId');
    const messageId = optionalText(value, 'messageId');
    return { roomId, ...(threadId ? { threadId } : {}), ...(messageId ? { messageId } : {}) };
};

export const askRequestOf = (input: unknown): AskRequest => {
    const params = isRecord(input) ? input : {};
    const kind = params.kind;
    if (typeof kind !== 'string' || !ASK_KINDS.includes(kind as AskKind)) {
        throw badParams(`kind must be one of ${ASK_KINDS.join(', ')}`);
    }
    const prompt = params.prompt ?? '';
    if (typeof prompt !== 'string') throw badParams('prompt must be a string');
    if (prompt.length > MAX_PROMPT) throw badParams(`prompt is longer than ${MAX_PROMPT} characters`);
    const target = targetOf(params.target);
    if (kind === 'free' && !prompt.trim()) throw badParams('prompt is required for a free request');
    const conversationId = optionalText(params, 'conversationId');
    if (conversationId !== undefined && !isConversationId(conversationId)) {
        throw badParams('conversationId must come from dou/ask/start');
    }
    return {
        prompt,
        kind: kind as AskKind,
        ...(target ? { target } : {}),
        ...(conversationId ? { conversationId } : {}),
    };
};

const runIdOf = (input: unknown): string => {
    const runId = isRecord(input) ? input.runId : undefined;
    if (typeof runId !== 'string' || !runId) throw badParams('runId is required');
    return runId;
};

const afterOf = (input: unknown): number => {
    const after = isRecord(input) ? input.after : undefined;
    if (after === undefined || after === null) return 0;
    if (typeof after !== 'number' || after < 0) throw badParams('after must be a seq number');
    return after;
};

export const askRpcMethods = (runner: AskRunner): Record<string, RpcMethod> => ({
    'dou/ask/start': async input => runner.start(askRequestOf(input)),
    'dou/ask/state': async input => runner.state(runIdOf(input), afterOf(input)),
    'dou/ask/cancel': async input => {
        runner.cancel(runIdOf(input));
        return {};
    },
});

export interface AskMethodOptions {
    profile: string;
    stage: Stage;
    activity?: ActivityLog;
    host?: ServiceHost;
    runner?: Partial<AskRunnerOptions>;
}

export const engineAskRunner = ({
    profile,
    stage,
    activity,
    host = defaultServiceHost(),
    runner = {},
}: AskMethodOptions): AskRunner =>
    createAskRunner({
        mcp: () => {
            try {
                return mcpCommandLine(stableProgram(host.execPath, host.argv1), profile, stage);
            } catch {
                throw new AgentToolError('agent_unavailable', 'agent_unavailable');
            }
        },
        cwd: join(profile, 'ask'),
        onEnd: end =>
            activity?.record({
                at: Date.now(),
                tool: `ask:${end.kind}`,
                kind: 'other',
                ...(end.target ? { room: end.target.roomId } : {}),
                ok: end.status === 'done',
                ...(end.status === 'done' ? {} : { error: end.status }),
            }),
        ...runner,
    });

export const askMethods = (options: AskMethodOptions): Record<string, RpcMethod> =>
    askRpcMethods(engineAskRunner(options));
