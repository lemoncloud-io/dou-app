import { spawn as spawnProcess } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';

import { AgentToolError } from '@chatic/agent-tools';

import type { McpCommandLine } from '../connect/claude';

import { draftAsText, splitAnswer } from './blocks';
import type { AnswerPart, Draft, Source } from './blocks';
import { checkClaude, commandFor, findClaude, withPath } from './claudeBinary';
import type { Availability } from './claudeBinary';
import { ASK_DENIED_TOOLS, ASK_READ_TOOLS, ASK_SERVER, ASK_SYSTEM_PROMPT, askPrompt, mcpToolName } from './prompts';
import type { AskKind, AskScope, AskTarget } from './prompts';
import { lineReader, readStreamLine } from './streamJson';

export type AskStatus = 'running' | 'done' | 'failed' | 'cancelled';

export type AskErrorCode = 'agent_unavailable' | 'timeout' | 'claude_failed' | 'session_changed';

export type AskEvent =
    | { seq: number; type: 'text'; text: string }
    | ({ seq: number; type: 'draft' } & Draft)
    | { seq: number; type: 'sources'; items: Source[] }
    | { seq: number; type: 'error'; code: AskErrorCode; text: string };

type NewEvent = AskEvent extends infer E ? (E extends AskEvent ? Omit<E, 'seq'> : never) : never;

export interface AskSession {
    id: string;
    resume: boolean;
}

export interface AskRequest {
    prompt: string;
    kind: AskKind;
    target?: AskTarget;
    scope?: AskScope;
    conversationId: string;
    cwd: string;
    session: AskSession;
    seqFrom?: number;
}

export interface AskRunEnd {
    runId: string;
    conversationId: string;
    kind: AskKind;
    target?: AskTarget;
    status: Exclude<AskStatus, 'running'>;
    events: AskEvent[];
}

export type McpLine = McpCommandLine;

export type Spawn = (
    file: string,
    args: string[],
    options: { cwd: string; env: NodeJS.ProcessEnv }
) => ChildProcessWithoutNullStreams;

export interface AskRunnerOptions {
    mcp: () => McpLine;
    available?: () => Promise<Availability>;
    spawn?: Spawn;
    env?: NodeJS.ProcessEnv;
    timeoutMs?: number;
    graceMs?: number;
    keepRuns?: number;
    newId?: () => string;
    onStarted?: (run: { runId: string; conversationId: string }) => void;
    onEnd?: (end: AskRunEnd) => void;
}

export interface AskRunner {
    start: (request: AskRequest) => Promise<{ runId: string; conversationId: string }>;
    state: (runId: string, after?: number) => { status: AskStatus; events: AskEvent[] };
    knows: (runId: string) => boolean;
    cancel: (runId: string) => void;
    running: () => { runId: string; conversationId: string } | null;
    stopAll: () => Promise<void>;
    idle: () => Promise<void>;
    forget: () => void;
}

export const ASK_TIMEOUT_MS = 5 * 60_000;
export const ASK_GRACE_MS = 3_000;
const KEEP_RUNS = 20;
const AVAILABLE_FOR_MS = 60_000;
const STDERR_LIMIT = 4_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isConversationId = (value: string): boolean => UUID.test(value);

const SIGNED_OUT =
    /(invalid api key|please run \/login|not logged in|failed to authenticate|authentication_error|oauth token (has )?(expired|revoked)|oauth session expired)/i;

export const claudeArgs = (mcp: McpLine, session: AskSession): string[] => [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--setting-sources',
    '',
    '--mcp-config',
    JSON.stringify({
        mcpServers: { [ASK_SERVER]: { command: mcp.command, args: mcp.args, ...(mcp.env ? { env: mcp.env } : {}) } },
    }),
    '--strict-mcp-config',
    '--tools',
    '',
    '--allowedTools',
    ...ASK_READ_TOOLS.map(mcpToolName),
    '--disallowedTools',
    ...ASK_DENIED_TOOLS.map(mcpToolName),
    '--permission-mode',
    'dontAsk',
    '--append-system-prompt',
    ASK_SYSTEM_PROMPT,
    ...(session.resume ? ['--resume', session.id] : ['--session-id', session.id]),
];

export const childEnv = (env: NodeJS.ProcessEnv, claudePath: string): NodeJS.ProcessEnv => {
    const next = withPath(claudePath, env);
    delete next.CLAUDECODE;
    return next;
};

export const allowedRooms = (target: AskTarget | undefined, scope: AskScope | undefined): string[] | null => {
    if (target) return [target.roomId];
    if (scope?.rooms?.length) return scope.rooms;
    return null;
};

export const outsideTarget = (part: AnswerPart, target: AskTarget | undefined, scope?: AskScope): boolean => {
    if (part.type !== 'draft') return false;
    const rooms = allowedRooms(target, scope);
    if (rooms && !rooms.includes(part.roomId)) return true;
    return target?.threadId !== undefined && part.threadId !== target.threadId;
};

interface Run {
    id: string;
    conversationId: string;
    kind: AskKind;
    target?: AskTarget;
    scope?: AskScope;
    seqFrom: number;
    status: AskStatus;
    events: AskEvent[];
    child?: ChildProcessWithoutNullStreams;
    timer?: ReturnType<typeof setTimeout>;
    exited?: Promise<void>;
}

const defaultSpawn: Spawn = (file, args, options) =>
    spawnProcess(file, args, { ...options, stdio: 'pipe', windowsHide: true });

const delay = (ms: number): Promise<void> =>
    new Promise(resolve => {
        setTimeout(resolve, ms).unref?.();
    });

export const createAskRunner = ({
    mcp,
    available = async () => checkClaude(findClaude()),
    spawn = defaultSpawn,
    env = process.env,
    timeoutMs = ASK_TIMEOUT_MS,
    graceMs = ASK_GRACE_MS,
    keepRuns = KEEP_RUNS,
    newId = randomUUID,
    onStarted,
    onEnd,
}: AskRunnerOptions): AskRunner => {
    const runs = new Map<string, Run>();
    let slot: Run | null = null;
    let checking = false;
    let checked: { at: number; found: Extract<Availability, { ok: true }> } | null = null;

    const check = async (): Promise<Availability> => {
        if (checked && Date.now() - checked.at < AVAILABLE_FOR_MS) return checked.found;
        const found = await available();
        checked = found.ok ? { at: Date.now(), found } : null;
        return found;
    };

    const add = (run: Run, event: NewEvent): void => {
        run.events.push({ ...event, seq: run.seqFrom + run.events.length + 1 } as AskEvent);
    };

    const release = (run: Run): void => {
        if (slot === run) slot = null;
    };

    const finish = (run: Run, status: Exclude<AskStatus, 'running'>): void => {
        if (run.status !== 'running') return;
        run.status = status;
        if (run.timer) clearTimeout(run.timer);
        if (!run.child) release(run);
        onEnd?.({
            runId: run.id,
            conversationId: run.conversationId,
            kind: run.kind,
            target: run.target,
            status,
            events: [...run.events],
        });
    };

    const stop = (run: Run): void => {
        const child = run.child;
        if (!child) return;
        child.kill('SIGTERM');
        const kill = setTimeout(() => child.kill('SIGKILL'), graceMs);
        kill.unref?.();
        child.once('exit', () => clearTimeout(kill));
    };

    const answered = (run: Run, text: string): void => {
        for (const part of splitAnswer(text)) {
            if (part.type === 'draft' && outsideTarget(part, run.target, run.scope)) {
                add(run, { type: 'text', text: draftAsText(part) });
            } else add(run, part);
        }
        finish(run, 'done');
    };

    const failed = (run: Run, text: string): void => {
        const signedOut = SIGNED_OUT.test(text);
        if (signedOut) checked = null;
        add(run, { type: 'error', code: signedOut ? 'agent_unavailable' : 'claude_failed', text });
        finish(run, 'failed');
    };

    const remember = (run: Run): void => {
        runs.set(run.id, run);
        for (const id of runs.keys()) {
            if (runs.size <= keepRuns) break;
            if (runs.get(id)?.status !== 'running') runs.delete(id);
        }
    };

    const launch = (run: Run, claudePath: string, line: McpLine, request: AskRequest): void => {
        let lastText = '';
        let stderr = '';
        let told = false;
        const command = commandFor(claudePath, claudeArgs(line, request.session));
        if (!command) throw new AgentToolError('agent_unavailable', 'agent_unavailable');
        const child = spawn(command[0], command[1], {
            cwd: request.cwd,
            env: childEnv(env, claudePath),
        });
        run.child = child;
        run.exited = new Promise(resolve => {
            child.once('exit', () => {
                release(run);
                resolve();
            });
            child.once('error', () => resolve());
        });
        const reader = lineReader(text => {
            for (const note of readStreamLine(text)) {
                if (note.kind === 'session') {
                    if (!told) onStarted?.({ runId: run.id, conversationId: run.conversationId });
                    told = true;
                } else if (note.kind === 'text') {
                    lastText = note.text;
                } else if (run.status === 'running') {
                    if (note.ok) answered(run, note.text || lastText);
                    else failed(run, note.text || stderr || 'Claude Code reported an error.');
                    setTimeout(() => stop(run), graceMs).unref?.();
                }
            }
        });
        child.stdout.setEncoding('utf8');
        child.stderr.setEncoding('utf8');
        child.stdout.on('data', (chunk: string) => reader.push(chunk));
        child.stderr.on('data', (chunk: string) => {
            stderr = (stderr + chunk).slice(-STDERR_LIMIT);
        });
        child.on('error', error => {
            run.child = undefined;
            checked = null;
            if (run.status === 'running') failed(run, error.message);
            release(run);
        });
        child.on('close', code => {
            reader.end();
            run.child = undefined;
            if (run.status === 'running') {
                if (code === 0) answered(run, lastText);
                else failed(run, (stderr || `Claude Code ended with code ${code}`).trim());
            }
            release(run);
        });
        child.stdin.on('error', () => undefined);
        child.stdin.end(
            askPrompt({
                kind: request.kind,
                prompt: request.prompt,
                target: request.target,
                scope: request.scope,
            })
        );
        run.timer = setTimeout(() => {
            if (run.status !== 'running') return;
            add(run, { type: 'error', code: 'timeout', text: `The request took longer than ${timeoutMs / 1000} s.` });
            finish(run, 'failed');
            stop(run);
        }, timeoutMs);
    };

    const waitExit = async (run: Run | null): Promise<void> => {
        if (run?.exited) await Promise.race([run.exited, delay(2 * graceMs)]);
    };

    return {
        start: async request => {
            if (checking || (slot && slot.status === 'running')) throw new AgentToolError('busy', 'busy');
            checking = true;
            let found: Availability;
            try {
                await waitExit(slot);
                found = await check();
            } finally {
                checking = false;
            }
            if (!found.ok) throw new AgentToolError('agent_unavailable', 'agent_unavailable');
            if (!commandFor(found.path, [])) {
                checked = null;
                throw new AgentToolError('agent_unavailable', 'agent_unavailable');
            }
            if (slot) throw new AgentToolError('busy', 'busy');
            const line = mcp();
            mkdirSync(request.cwd, { recursive: true, mode: 0o700 });
            const run: Run = {
                id: newId(),
                conversationId: request.conversationId,
                kind: request.kind,
                ...(request.target ? { target: request.target } : {}),
                ...(request.scope ? { scope: request.scope } : {}),
                seqFrom: request.seqFrom ?? 0,
                status: 'running',
                events: [],
            };
            slot = run;
            remember(run);
            try {
                launch(run, found.path, line, request);
            } catch (error) {
                stop(run);
                run.child = undefined;
                failed(run, error instanceof Error ? error.message : String(error));
                release(run);
            }
            return { runId: run.id, conversationId: run.conversationId };
        },
        state: (runId, after = 0) => {
            const run = runs.get(runId);
            if (!run) throw new AgentToolError('not_found', `No request ${runId}.`);
            return { status: run.status, events: run.events.filter(event => event.seq > after) };
        },
        knows: runId => runs.has(runId),
        cancel: runId => {
            const run = runs.get(runId);
            if (!run) throw new AgentToolError('not_found', `No request ${runId}.`);
            finish(run, 'cancelled');
            stop(run);
        },
        running: () =>
            slot && slot.status === 'running' ? { runId: slot.id, conversationId: slot.conversationId } : null,
        stopAll: async () => {
            const run = slot;
            if (!run) return;
            finish(run, 'cancelled');
            stop(run);
            await waitExit(run);
        },
        idle: () => waitExit(slot),
        forget: () => {
            for (const [id, run] of runs) if (run !== slot) runs.delete(id);
        },
    };
};
