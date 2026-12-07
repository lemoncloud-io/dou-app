import { spawn as spawnProcess } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';

import { AgentToolError } from '@chatic/agent-tools';

import { checkClaude, findClaude, withPath } from './claudeBinary';
import type { Availability } from './claudeBinary';
import { splitAnswer } from './drafts';
import type { AnswerPart } from './drafts';
import { ASK_DENIED_TOOLS, ASK_READ_TOOLS, ASK_SERVER, ASK_SYSTEM_PROMPT, askPrompt, mcpToolName } from './prompts';
import type { AskKind, AskTarget } from './prompts';
import { lineReader, readStreamLine } from './streamJson';

export type AskStatus = 'running' | 'done' | 'failed' | 'cancelled';

export type AskErrorCode = 'agent_unavailable' | 'timeout' | 'claude_failed';

export type AskEvent =
    | { seq: number; type: 'text'; text: string }
    | { seq: number; type: 'draft'; roomId: string; threadId?: string; text: string }
    | { seq: number; type: 'error'; code: AskErrorCode; text: string };

type NewEvent = AskEvent extends infer E ? (E extends AskEvent ? Omit<E, 'seq'> : never) : never;

export interface AskRequest {
    prompt: string;
    kind: AskKind;
    target?: AskTarget;
    conversationId?: string;
}

export interface AskRunEnd {
    runId: string;
    conversationId: string;
    kind: AskKind;
    target?: AskTarget;
    status: Exclude<AskStatus, 'running'>;
}

export interface McpLine {
    command: string;
    args: string[];
}

export type Spawn = (
    file: string,
    args: string[],
    options: { cwd: string; env: NodeJS.ProcessEnv }
) => ChildProcessWithoutNullStreams;

export interface AskRunnerOptions {
    mcp: () => McpLine;
    cwd: string;
    available?: () => Promise<Availability>;
    spawn?: Spawn;
    env?: NodeJS.ProcessEnv;
    timeoutMs?: number;
    graceMs?: number;
    keepRuns?: number;
    newId?: () => string;
    onEnd?: (end: AskRunEnd) => void;
}

export interface AskRunner {
    start: (request: AskRequest) => Promise<{ runId: string; conversationId: string }>;
    state: (runId: string, after?: number) => { status: AskStatus; events: AskEvent[] };
    cancel: (runId: string) => void;
    busy: () => boolean;
}

export const ASK_TIMEOUT_MS = 5 * 60_000;
export const ASK_GRACE_MS = 3_000;
const KEEP_RUNS = 20;
const AVAILABLE_FOR_MS = 60_000;
const KEEP_CONVERSATIONS = 200;
const STDERR_LIMIT = 4_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isConversationId = (value: string): boolean => UUID.test(value);

const SIGNED_OUT =
    /(invalid api key|please run \/login|not logged in|failed to authenticate|authentication_error|oauth token (has )?(expired|revoked)|oauth session expired)/i;

export const claudeArgs = (mcp: McpLine, session: { resume: boolean; id: string }): string[] => [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--setting-sources',
    '',
    '--mcp-config',
    JSON.stringify({ mcpServers: { [ASK_SERVER]: { command: mcp.command, args: mcp.args } } }),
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

export const outsideTarget = (part: AnswerPart, target: AskTarget | undefined): boolean =>
    part.type === 'draft' &&
    target !== undefined &&
    (part.roomId !== target.roomId || (target.threadId !== undefined && part.threadId !== target.threadId));

const draftAsText = (part: Extract<AnswerPart, { type: 'draft' }>): string =>
    ['```dou-draft', JSON.stringify({ roomId: part.roomId, threadId: part.threadId, text: part.text }), '```'].join(
        '\n'
    );

interface Run {
    id: string;
    conversationId: string;
    kind: AskKind;
    target?: AskTarget;
    status: AskStatus;
    events: AskEvent[];
    child?: ChildProcessWithoutNullStreams;
    timer?: ReturnType<typeof setTimeout>;
    exited?: Promise<void>;
}

const defaultSpawn: Spawn = (file, args, options) => spawnProcess(file, args, { ...options, stdio: 'pipe' });

const delay = (ms: number): Promise<void> =>
    new Promise(resolve => {
        setTimeout(resolve, ms).unref?.();
    });

const capped = (set: Set<string>, limit: number): void => {
    for (const value of set) {
        if (set.size <= limit) break;
        set.delete(value);
    }
};

export const createAskRunner = ({
    mcp,
    cwd,
    available = async () => checkClaude(findClaude()),
    spawn = defaultSpawn,
    env = process.env,
    timeoutMs = ASK_TIMEOUT_MS,
    graceMs = ASK_GRACE_MS,
    keepRuns = KEEP_RUNS,
    newId = randomUUID,
    onEnd,
}: AskRunnerOptions): AskRunner => {
    const runs = new Map<string, Run>();
    const started = new Set<string>();
    const unstarted = new Set<string>();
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
        run.events.push({ ...event, seq: run.events.length + 1 } as AskEvent);
    };

    const release = (run: Run): void => {
        if (slot === run) slot = null;
    };

    const finish = (run: Run, status: Exclude<AskStatus, 'running'>): void => {
        if (run.status !== 'running') return;
        run.status = status;
        if (run.timer) clearTimeout(run.timer);
        if (!run.child) release(run);
        onEnd?.({ runId: run.id, conversationId: run.conversationId, kind: run.kind, target: run.target, status });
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
            if (part.type === 'draft' && outsideTarget(part, run.target)) {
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

    const launch = (run: Run, claudePath: string, line: McpLine, request: AskRequest, resume: boolean): void => {
        let lastText = '';
        let stderr = '';
        const child = spawn(claudePath, claudeArgs(line, { resume, id: run.conversationId }), {
            cwd,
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
                    started.add(run.conversationId);
                    unstarted.delete(run.conversationId);
                    capped(started, KEEP_CONVERSATIONS);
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
        child.stdin.end(askPrompt(request.kind, request.prompt, request.target));
        run.timer = setTimeout(() => {
            if (run.status !== 'running') return;
            add(run, { type: 'error', code: 'timeout', text: `The request took longer than ${timeoutMs / 1000} s.` });
            finish(run, 'failed');
            stop(run);
        }, timeoutMs);
    };

    return {
        start: async request => {
            if (checking || (slot && slot.status === 'running')) throw new AgentToolError('busy', 'busy');
            checking = true;
            let found: Availability;
            try {
                if (slot?.exited) await Promise.race([slot.exited, delay(2 * graceMs)]);
                found = await check();
            } finally {
                checking = false;
            }
            if (!found.ok) throw new AgentToolError('agent_unavailable', 'agent_unavailable');
            if (slot) throw new AgentToolError('busy', 'busy');
            const line = mcp();
            mkdirSync(cwd, { recursive: true });
            const given = request.conversationId;
            const conversationId = given ?? newId();
            const resume = given !== undefined && (started.has(given) || !unstarted.has(given));
            if (!started.has(conversationId)) {
                unstarted.add(conversationId);
                capped(unstarted, KEEP_CONVERSATIONS);
            }
            const run: Run = {
                id: newId(),
                conversationId,
                kind: request.kind,
                ...(request.target ? { target: request.target } : {}),
                status: 'running',
                events: [],
            };
            slot = run;
            remember(run);
            try {
                launch(run, found.path, line, request, resume);
            } catch (error) {
                stop(run);
                run.child = undefined;
                failed(run, error instanceof Error ? error.message : String(error));
                release(run);
            }
            return { runId: run.id, conversationId };
        },
        state: (runId, after = 0) => {
            const run = runs.get(runId);
            if (!run) throw new AgentToolError('not_found', `No request ${runId}.`);
            return { status: run.status, events: run.events.filter(event => event.seq > after) };
        },
        cancel: runId => {
            const run = runs.get(runId);
            if (!run) throw new AgentToolError('not_found', `No request ${runId}.`);
            finish(run, 'cancelled');
            stop(run);
        },
        busy: () => checking || slot !== null,
    };
};
