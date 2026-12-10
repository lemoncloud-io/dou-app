import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';
import { readSession, sessionCommands } from '@chatic/runtime/api';

import type { ActivityLog } from '../mcp/activity';
import { isGuestSession } from '../mcp/guestMethod';
import type { Posted } from '../mcp/requestMethods';
import type { RpcMethod } from '../mcp/server';
import { mcpCommandLine } from '../connect/claude';
import { defaultServiceHost } from '../service/host';
import type { ServiceHost } from '../service/host';
import { programToRun } from '../service/launchd';
import type { Stage } from '../stage/presets';
import { WORK_DIR, askRoot, draftsLeft, ensureDir, historyStore, lastSeq, titleOf, userDir, workDir } from './history';
import type { AskChips, Conversation, HistoryStore, StoredTurn } from './history';
import { ASK_KINDS, KINDS_NEEDING_PROMPT } from './prompts';
import type { AskKind, AskScope, AskTarget } from './prompts';
import { createAskRunner, isConversationId } from './runner';
import type { AskRunEnd, AskRunner, AskRunnerOptions } from './runner';
import { countTranscripts, removeTranscript, removeTranscripts } from './transcripts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const badParams = (message: string): AgentToolError => new AgentToolError('bad_params', message);

const MAX_PROMPT = 8_000;
const MAX_SCOPE_IDS = 50;
const MAX_TITLE = 80;
const LIST_DEFAULT = 50;
const LIST_LIMIT = 200;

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

const SCOPE_KEYS = ['rooms'];

export const scopeOf = (value: unknown): AskScope | undefined => {
    if (value === undefined || value === null) return undefined;
    if (!isRecord(value)) throw badParams('scope must be { rooms? }');
    const unknown = Object.keys(value).filter(key => !SCOPE_KEYS.includes(key));
    if (unknown.length) throw badParams(`scope takes only rooms, not ${unknown.join(', ')}`);
    const rooms = value.rooms;
    if (rooms === undefined || rooms === null) return undefined;
    if (!Array.isArray(rooms) || rooms.some(id => typeof id !== 'string' || !id.trim())) {
        throw badParams('scope.rooms must be a list of room ids');
    }
    if (rooms.length > MAX_SCOPE_IDS) throw badParams(`scope.rooms has more than ${MAX_SCOPE_IDS} ids`);
    const ids = [...new Set(rooms as string[])];
    return ids.length ? { rooms: ids } : undefined;
};

export interface AskStart {
    prompt: string;
    kind: AskKind;
    target?: AskTarget;
    scope?: AskScope;
    conversationId?: string;
}

export const askRequestOf = (input: unknown): AskStart => {
    const params = isRecord(input) ? input : {};
    const kind = params.kind;
    if (typeof kind !== 'string' || !ASK_KINDS.includes(kind as AskKind)) {
        throw badParams(`kind must be one of ${ASK_KINDS.join(', ')}`);
    }
    const prompt = params.prompt ?? '';
    if (typeof prompt !== 'string') throw badParams('prompt must be a string');
    if (prompt.length > MAX_PROMPT) throw badParams(`prompt is longer than ${MAX_PROMPT} characters`);
    const target = targetOf(params.target);
    const scope = scopeOf(params.scope);
    if (KINDS_NEEDING_PROMPT.includes(kind as AskKind) && !prompt.trim()) {
        throw badParams(`prompt is required for a ${kind} request`);
    }
    if (kind === 'react' && !target?.messageId && !prompt.trim()) {
        throw badParams('a react request needs a target message or a prompt');
    }
    const conversationId = optionalText(params, 'conversationId');
    if (conversationId !== undefined && !isConversationId(conversationId)) {
        throw badParams('conversationId must come from dou/ask/start');
    }
    return {
        prompt,
        kind: kind as AskKind,
        ...(target ? { target } : {}),
        ...(scope ? { scope } : {}),
        ...(conversationId ? { conversationId } : {}),
    };
};

const textParam = (input: unknown, key: string): string => {
    const value = isRecord(input) ? input[key] : undefined;
    if (typeof value !== 'string' || !value) throw badParams(`${key} is required`);
    return value;
};

const afterOf = (input: unknown): number => {
    const after = isRecord(input) ? input.after : undefined;
    if (after === undefined || after === null) return 0;
    if (typeof after !== 'number' || after < 0) throw badParams('after must be a seq number');
    return after;
};

const conversationIdOf = (input: unknown): string => {
    const id = textParam(input, 'conversationId');
    if (!isConversationId(id)) throw badParams('conversationId must come from dou/ask/start');
    return id;
};

export interface ListCursor {
    updatedAt: number;
    conversationId: string;
}

export interface ListQuery {
    before?: ListCursor;
    limit: number;
}

const cursorText = (conversation: Conversation): string => `${conversation.updatedAt}_${conversation.conversationId}`;

const cursorOf = (value: unknown): ListCursor | undefined => {
    if (value === undefined || value === null) return undefined;
    const match = typeof value === 'string' ? /^(\d+)_([0-9a-f-]{36})$/i.exec(value) : null;
    if (!match) throw badParams('before must be the next value of an earlier list');
    return { updatedAt: Number(match[1]), conversationId: match[2] };
};

export const listQueryOf = (input: unknown): ListQuery => {
    const params = isRecord(input) ? input : {};
    const before = cursorOf(params.before);
    const limit = params.limit ?? LIST_DEFAULT;
    if (typeof limit !== 'number' || !Number.isFinite(limit) || limit < 1) {
        throw badParams('limit must be a positive number');
    }
    return { limit: Math.min(Math.floor(limit), LIST_LIMIT), ...(before ? { before } : {}) };
};

const newestFirst = (a: Conversation, b: Conversation): number =>
    b.updatedAt - a.updatedAt || a.conversationId.localeCompare(b.conversationId);

export const titleUpdateOf = (input: unknown): string => {
    const title = isRecord(input) ? input.title : undefined;
    if (typeof title !== 'string' || !title.trim()) throw badParams('title must be text');
    if ([...title.trim()].length > MAX_TITLE) throw badParams(`title is longer than ${MAX_TITLE}`);
    return title.trim();
};

export const listItem = (conversation: Conversation) => ({
    conversationId: conversation.conversationId,
    title: conversation.title,
    kind: conversation.kind,
    scope: conversation.scope,
    updatedAt: conversation.updatedAt,
    drafts: draftsLeft(conversation),
});

export const listConversations = (conversations: Conversation[], query: ListQuery) => {
    const before = query.before;
    const kept = conversations
        .filter(
            conversation =>
                !before ||
                newestFirst(conversation, {
                    ...conversation,
                    updatedAt: before.updatedAt,
                    conversationId: before.conversationId,
                }) > 0
        )
        .sort(newestFirst);
    const page = kept.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
        items: page.map(listItem),
        ...(kept.length > query.limit && last ? { next: cursorText(last) } : {}),
    };
};

const conversationView = (conversation: Conversation, alive: (runId: string) => boolean) => ({
    conversationId: conversation.conversationId,
    title: conversation.title,
    kind: conversation.kind,
    scope: conversation.scope,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
    turns: conversation.turns.map(turn => ({
        runId: turn.runId,
        kind: turn.kind,
        prompt: turn.prompt,
        chips: turn.chips,
        at: turn.at,
        status: turn.status === 'running' && !alive(turn.runId) ? ('failed' as const) : turn.status,
        events: turn.events,
    })),
});

export const markPosted = (conversations: Conversation[], post: Posted): Conversation | null => {
    const newest = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);
    for (const conversation of newest) {
        for (const turn of [...conversation.turns].reverse()) {
            for (const event of [...turn.events].reverse()) {
                if (event.type !== 'draft' || event.sent || event.roomId !== post.roomId) continue;
                if ((event.threadId ?? null) !== (post.threadId ?? null)) continue;
                event.sent = true;
                return conversation;
            }
        }
    }
    return null;
};

export interface AskUser {
    userId: string | null;
    guest: boolean;
}

export const sessionUser = (): AskUser => {
    const session = readSession();
    const userId = session.auth.isAuthenticated ? (session.context.identity.userId ?? null) : null;
    return { userId, guest: isGuestSession(session) };
};

export interface AskMethodOptions {
    profile: string;
    stage: Stage;
    activity?: ActivityLog;
    host?: ServiceHost;
    runner?: Partial<AskRunnerOptions>;
    user?: () => AskUser;
    logout?: () => Promise<void>;
    now?: () => number;
    newId?: () => string;
    program?: readonly string[];
}

export interface AskService {
    methods: Record<string, RpcMethod>;
    posted: (post: Posted) => Promise<boolean>;
    running: () => boolean;
}

interface RunInfo {
    userId: string;
    conversationId: string;
    sessionId: string;
    seqFrom: number;
}

const askUserDirs = (profile: string): string[] => {
    try {
        return readdirSync(askRoot(profile), { withFileTypes: true })
            .filter(entry => entry.isDirectory())
            .map(entry => join(askRoot(profile), entry.name));
    } catch {
        return [];
    }
};

const askWorkDirs = (profile: string): string[] => [
    askRoot(profile),
    ...askUserDirs(profile).map(dir => join(dir, WORK_DIR)),
];

export const clearAskFiles = (profile: string, env: NodeJS.ProcessEnv = process.env): void => {
    for (const dir of askWorkDirs(profile)) removeTranscripts(dir, env);
    rmSync(askRoot(profile), { recursive: true, force: true });
};

const LAST_USER = '.last-user.json';

export const askService = ({
    profile,
    stage,
    activity,
    host = defaultServiceHost(),
    runner: runnerOptions = {},
    user = sessionUser,
    logout = () => sessionCommands().logout(),
    now = Date.now,
    newId = randomUUID,
    program,
}: AskMethodOptions): AskService => {
    const env = runnerOptions.env ?? process.env;
    const runs = new Map<string, RunInfo>();
    const moved = new Map<string, string>();
    const earlyStarts = new Set<string>();
    const earlyEnds = new Map<string, AskRunEnd>();
    const owners = new Map<string, string>();
    let known: AskUser | null = null;

    const storeOf = (userId: string): HistoryStore => historyStore(userDir(profile, userId));
    const lastFile = join(askRoot(profile), LAST_USER);
    const ownerOf = (userId: string): string => moved.get(userId) ?? userId;

    const readLast = (): AskUser | null => {
        try {
            const value: unknown = JSON.parse(readFileSync(lastFile, 'utf8'));
            if (isRecord(value) && typeof value.userId === 'string' && typeof value.guest === 'boolean') {
                return { userId: value.userId, guest: value.guest };
            }
        } catch {
            return null;
        }
        return null;
    };

    const writeLast = (next: AskUser): void => {
        ensureDir(askRoot(profile));
        writeFileSync(lastFile, JSON.stringify(next), { mode: 0o600 });
        chmodSync(lastFile, 0o600);
    };

    const adopt = (guestId: string, accountId: string): void => {
        moved.set(guestId, accountId);
        const from = storeOf(guestId);
        if (!existsSync(from.dir)) return;
        const to = storeOf(accountId);
        const work = workDir(profile, accountId);
        for (const conversation of from.list()) {
            if (to.read(conversation.conversationId)) continue;
            conversation.session = { id: newId(), started: false, workDir: work };
            to.write(conversation);
        }
        removeTranscripts(workDir(profile, guestId), env);
        rmSync(from.dir, { recursive: true, force: true });
    };

    const dropRuns = async (): Promise<void> => {
        await runner.stopAll();
        runner.forget();
        owners.clear();
    };

    const settle = async (): Promise<string | null> => {
        const current = user();
        if (!current.userId) {
            if (known?.userId) await dropRuns();
            return null;
        }
        if (known && known.userId === current.userId && known.guest === current.guest) return current.userId;
        const last = known ?? readLast();
        if (last?.userId && last.userId !== current.userId) {
            await dropRuns();
            if (last.guest && !current.guest) adopt(last.userId, current.userId);
        }
        writeLast(current);
        known = current;
        return current.userId;
    };

    const applyStarted = (runId: string): void => {
        const info = runs.get(runId);
        if (!info) {
            earlyStarts.add(runId);
            return;
        }
        storeOf(ownerOf(info.userId)).update(info.conversationId, conversation => {
            if (conversation.session.id === info.sessionId) conversation.session.started = true;
        });
    };

    const applyEnd = (end: AskRunEnd): void => {
        const info = runs.get(end.runId);
        if (!info) {
            earlyEnds.set(end.runId, end);
            return;
        }
        runs.delete(end.runId);
        const owner = ownerOf(info.userId);
        const changed = user().userId !== owner;
        storeOf(owner).update(info.conversationId, conversation => {
            const turn = conversation.turns.find(candidate => candidate.runId === end.runId);
            if (!turn) return;
            turn.status = changed ? 'failed' : end.status;
            turn.events = changed
                ? [
                      {
                          seq: info.seqFrom + 1,
                          type: 'error',
                          code: 'session_changed',
                          text: 'The account changed while the request ran.',
                      },
                  ]
                : end.events;
            conversation.updatedAt = now();
        });
    };

    const runner: AskRunner = createAskRunner({
        mcp: () => {
            try {
                return mcpCommandLine(programToRun(program, host.execPath, host.argv1), profile, stage);
            } catch {
                throw new AgentToolError('agent_unavailable', 'agent_unavailable');
            }
        },
        newId,
        ...runnerOptions,
        onStarted: run => {
            applyStarted(run.runId);
            runnerOptions.onStarted?.(run);
        },
        onEnd: end => {
            applyEnd(end);
            activity?.record({
                at: now(),
                tool: `ask:${end.kind}`,
                kind: 'other',
                ...(end.target ? { room: end.target.roomId } : {}),
                ok: end.status === 'done',
                ...(end.status === 'done' ? {} : { error: end.status }),
            });
            runnerOptions.onEnd?.(end);
        },
    });

    const signedIn = async (): Promise<string> => {
        const userId = await settle();
        if (!userId) throw new AgentToolError('not_signed_in', 'not_signed_in');
        return userId;
    };

    const start = async (input: unknown) => {
        const request = askRequestOf(input);
        const userId = await signedIn();
        const store = storeOf(userId);
        const existing = request.conversationId ? store.read(request.conversationId) : null;
        if (request.conversationId && !existing) {
            throw new AgentToolError('not_found', `No conversation ${request.conversationId}.`);
        }
        const work = workDir(profile, userId);
        ensureDir(askRoot(profile));
        ensureDir(store.dir);
        ensureDir(work);
        const sameFolder = existing?.session.workDir === work;
        const session =
            existing && sameFolder
                ? { id: existing.session.id, resume: existing.session.started }
                : { id: newId(), resume: false };
        const conversationId = existing?.conversationId ?? newId();
        const chips: AskChips = { ...(request.scope ?? {}), ...(request.target ? { target: request.target } : {}) };
        const started = await runner.start({
            prompt: request.prompt,
            kind: request.kind,
            ...(request.target ? { target: request.target } : {}),
            ...(request.scope ? { scope: request.scope } : {}),
            conversationId,
            cwd: work,
            session,
            seqFrom: lastSeq(existing),
        });
        if (user().userId !== userId) {
            runner.cancel(started.runId);
            earlyEnds.delete(started.runId);
            throw new AgentToolError('session_changed', 'The account changed while the request started. Ask again.');
        }
        const at = now();
        const turn: StoredTurn = {
            runId: started.runId,
            kind: request.kind,
            prompt: request.prompt,
            chips,
            at,
            status: 'running',
            events: [],
        };
        if (existing) {
            const appended = store.update(conversationId, conversation => {
                if (!sameFolder) conversation.session = { id: session.id, started: false, workDir: work };
                if (!conversation.title) conversation.title = titleOf(request.prompt);
                conversation.turns.push(turn);
                conversation.updatedAt = at;
            });
            if (!appended) {
                runner.cancel(started.runId);
                earlyEnds.delete(started.runId);
                throw new AgentToolError('not_found', `No conversation ${conversationId}.`);
            }
        } else {
            store.write({
                version: 1,
                conversationId,
                title: titleOf(request.prompt),
                kind: request.kind,
                scope: chips,
                createdAt: at,
                updatedAt: at,
                session: { id: session.id, started: false, workDir: work },
                turns: [turn],
            });
        }
        owners.set(started.runId, userId);
        runs.set(started.runId, { userId, conversationId, sessionId: session.id, seqFrom: lastSeq(existing) });
        if (earlyStarts.delete(started.runId)) applyStarted(started.runId);
        const early = earlyEnds.get(started.runId);
        if (early) {
            earlyEnds.delete(started.runId);
            applyEnd(early);
        }
        return started;
    };

    const userDirs = (): string[] => askUserDirs(profile);
    const workDirs = (): string[] => askWorkDirs(profile);

    const counts = () => ({
        history: userDirs().reduce((total, dir) => total + historyStore(dir).ids().length, 0),
        transcripts: workDirs().reduce((total, dir) => total + countTranscripts(dir, env), 0),
        activity: activity?.list().length ?? 0,
        routines: 0,
    });

    const ownRun = async (input: unknown): Promise<string> => {
        const runId = textParam(input, 'runId');
        const userId = await settle();
        const owner = owners.get(runId);
        if (!userId || !owner || ownerOf(owner) !== userId) {
            throw new AgentToolError('not_found', `No request ${runId}.`);
        }
        return runId;
    };

    const methods: Record<string, RpcMethod> = {
        'dou/ask/start': start,
        'dou/ask/state': async input => runner.state(await ownRun(input), afterOf(input)),
        'dou/ask/cancel': async input => {
            runner.cancel(await ownRun(input));
            return {};
        },
        'dou/ask/list': async input => {
            const query = listQueryOf(input);
            const userId = await settle();
            if (!userId) return { items: [] };
            return listConversations(storeOf(userId).list(), query);
        },
        'dou/ask/get': async input => {
            const conversationId = conversationIdOf(input);
            const conversation = storeOf(await signedIn()).read(conversationId);
            if (!conversation) throw new AgentToolError('not_found', `No conversation ${conversationId}.`);
            return { conversation: conversationView(conversation, runner.knows) };
        },
        'dou/ask/update': async input => {
            const conversationId = conversationIdOf(input);
            const title = titleUpdateOf(input);
            const found = storeOf(await signedIn()).update(conversationId, conversation => {
                conversation.title = title;
            });
            if (!found) throw new AgentToolError('not_found', `No conversation ${conversationId}.`);
            return {};
        },
        'dou/ask/delete': async input => {
            const all = isRecord(input) && input.all === true;
            const conversationId = all ? null : conversationIdOf(input);
            const userId = await signedIn();
            const store = storeOf(userId);
            const busy = (): boolean => {
                const running = runner.running();
                return Boolean(running && (all || running.conversationId === conversationId));
            };
            if (busy()) throw new AgentToolError('busy', 'busy');
            await runner.idle();
            if (busy()) throw new AgentToolError('busy', 'busy');
            if (all) {
                const ids = store.ids();
                for (const id of ids) store.remove(id);
                removeTranscripts(workDir(profile, userId), env);
                return { deleted: ids.length };
            }
            const conversation = conversationId ? store.read(conversationId) : null;
            if (!conversation || !conversationId) return { deleted: 0 };
            removeTranscript(conversation.session.workDir, conversation.session.id, env);
            store.remove(conversationId);
            return { deleted: 1 };
        },
        'dou/session/logout': async input => {
            const dryRun = isRecord(input) && input.dryRun === true;
            await settle();
            const found = counts();
            if (dryRun) return { ...found, done: false };
            await dropRuns();
            clearAskFiles(profile, env);
            const cleared = activity?.clear() ?? 0;
            moved.clear();
            known = null;
            await logout();
            return { ...found, activity: cleared, done: true };
        },
    };

    return {
        methods,
        posted: async post => {
            try {
                const userId = await settle();
                if (!userId) return false;
                const store = storeOf(userId);
                const conversation = markPosted(store.list(), post);
                if (conversation) store.write(conversation);
                return conversation !== null;
            } catch {
                return false;
            }
        },
        running: () => runner.running() !== null,
    };
};

export const askMethods = (options: AskMethodOptions): Record<string, RpcMethod> => askService(options).methods;
