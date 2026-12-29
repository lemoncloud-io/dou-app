import {
    chmodSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    readdirSync,
    realpathSync,
    rmSync,
    statSync,
    writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { POST_TOOL_NAMES } from '@chatic/agent-tools';

import { createActivityLog } from '../mcp/activity';
import {
    checkClaude,
    claudeCandidates,
    codexCandidates,
    commandFor,
    execFileResult,
    findClaude,
    launchOf,
} from './claudeBinary';
import type { ToolFiles } from './claudeBinary';
import { splitAnswer } from './blocks';
import { historyStore, titleOf, userDir, workDir } from './history';
import {
    askMethods,
    askRequestOf,
    askService,
    clearAskFiles,
    listConversations,
    listQueryOf,
    markPosted,
    scopeOf,
} from './methods';
import type { AskUser } from './methods';
import { ASK_KINDS, ASK_SYSTEM_PROMPT, askPrompt } from './prompts';
import type { AskKind } from './prompts';
import { claudeArgs, outsideTarget } from './runner';
import type { McpLine } from './runner';
import { projectKey } from './transcripts';
import { readStreamLine } from './streamJson';

const FAKE_CLAUDE = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
const mode = process.env.FAKE_CLAUDE_MODE || 'summary';
if (args[0] === '--version') { console.log('9.9.9 (Claude Code)'); process.exit(0); }
if (args[0] === 'auth') {
  const loggedIn = process.env.FAKE_CLAUDE_SIGNED_OUT !== '1';
  console.log(JSON.stringify({ loggedIn, authMethod: loggedIn ? 'claude.ai' : 'none' }));
  process.exit(loggedIn ? 0 : 1);
}
let input = '';
process.stdin.on('data', chunk => (input += chunk));
process.stdin.on('end', () => {
  const log = process.env.FAKE_CLAUDE_LOG;
  if (log) fs.appendFileSync(log, JSON.stringify({ args, input, cwd: process.cwd(), claudecode: process.env.CLAUDECODE || null }) + '\\n');
  const at = args.indexOf('--session-id') >= 0 ? args.indexOf('--session-id') : args.indexOf('--resume');
  const session_id = args[at + 1];
  const out = value => process.stdout.write(JSON.stringify(value) + '\\n');
  const config = process.env.CLAUDE_CONFIG_DIR;
  if (config && session_id) {
    const folder = require('node:path').join(config, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
    fs.mkdirSync(folder, { recursive: true });
    fs.appendFileSync(require('node:path').join(folder, session_id + '.jsonl'), JSON.stringify({ input }) + '\\n');
  }
  const blocks = {
    sources: 'Mina asked for the report by Friday.\\n\\u0060\\u0060\\u0060dou-sources\\n{"items":[{"roomId":"r1","messageId":"m1","from":"Mina","at":1700000000000}]}\\n\\u0060\\u0060\\u0060',
  };
  if (blocks[mode]) {
    out({ type: 'system', subtype: 'init', session_id });
    out({ type: 'result', subtype: 'success', is_error: false, result: blocks[mode], session_id });
    return;
  }
  if (mode === 'hang') { out({ type: 'system', subtype: 'init', session_id }); setInterval(() => {}, 1000); return; }
  if (mode === 'stubborn') {
    process.on('SIGTERM', () => {});
    out({ type: 'system', subtype: 'init', session_id });
    setInterval(() => {}, 1000);
    return;
  }
  if (mode === 'linger') {
    out({ type: 'system', subtype: 'init', session_id });
    out({ type: 'result', subtype: 'success', is_error: false, result: 'Done early.', session_id });
    setInterval(() => {}, 1000);
    return;
  }
  if (mode === 'other_room') {
    out({ type: 'system', subtype: 'init', session_id });
    out({ type: 'result', subtype: 'success', is_error: false, result: '\\u0060\\u0060\\u0060dou-draft\\n{"roomId":"secret","text":"leak"}\\n\\u0060\\u0060\\u0060', session_id });
    return;
  }
  if (mode === 'crash') { process.stderr.write('boom'); process.exit(3); }
  out({ type: 'system', subtype: 'init', session_id, tools: [] });
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__dou__messages_read', input: {} }] }, session_id });
  if (mode === 'signed_out') {
    out({ type: 'result', subtype: 'success', is_error: true, result: 'Invalid API key · Please run /login', session_id });
    return;
  }
  const answer = mode === 'draft'
    ? 'Here is a reply.\\n\\n\\u0060\\u0060\\u0060dou-draft\\n{"roomId":"r1","threadId":"m9","text":"Thanks, I will check today."}\\n\\u0060\\u0060\\u0060\\nShort and polite.'
    : 'The room agreed to ship on Friday.';
  const line = JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: answer }] }, session_id });
  process.stdout.write(line.slice(0, 10));
  setTimeout(() => {
    process.stdout.write(line.slice(10) + '\\n');
    out({ type: 'result', subtype: 'success', is_error: false, result: answer, session_id });
  }, 20);
});
`;

let dir: string;
let fake: string;
let log: string;

beforeAll(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'dou-ask-')));
    fake = join(dir, 'claude');
    log = join(dir, 'calls.jsonl');
    writeFileSync(fake, FAKE_CLAUDE);
    chmodSync(fake, 0o755);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

let me: AskUser = { userId: 'u1', guest: false };
let signOuts = 0;

beforeEach(() => {
    writeFileSync(log, '');
    me = { userId: 'u1', guest: false };
});

const calls = (): { args: string[]; input: string; cwd: string; claudecode: string | null }[] =>
    readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line));

const MCP = { command: '/opt/dou/bin/dou', args: ['mcp', '--profile', '/p'] };

const profileDir = (): string => join(dir, 'profile');
const claudeHome = (): string => join(dir, 'claude-home');

const methodsFor = (mode: string, extra: Record<string, unknown> = {}, profile = profileDir()) => {
    const activity = createActivityLog();
    const service = askService({
        profile,
        stage: 'prod',
        activity,
        user: () => me,
        logout: async () => {
            signOuts += 1;
            me = { userId: null, guest: false };
        },
        runner: {
            mcp: () => MCP,
            available: async () => ({ ok: true, path: fake }),
            env: {
                ...process.env,
                FAKE_CLAUDE_MODE: mode,
                FAKE_CLAUDE_LOG: log,
                CLAUDECODE: '1',
                CLAUDE_CONFIG_DIR: claudeHome(),
            },
            ...extra,
        },
    });
    return { methods: service.methods, activity, service };
};

const sessionOf = (call: { args: string[] }): string => {
    const at =
        call.args.indexOf('--session-id') >= 0 ? call.args.indexOf('--session-id') : call.args.indexOf('--resume');
    return call.args[at + 1];
};

type State = { status: string; events: { seq: number; type: string; [key: string]: unknown }[] };

const startWhenFree = async (methods: ReturnType<typeof askMethods>): Promise<{ runId: string }> => {
    for (let i = 0; i < 200; i += 1) {
        try {
            return (await methods['dou/ask/start']({ kind: 'free', prompt: 'next' })) as { runId: string };
        } catch (error) {
            if ((error as { code?: string }).code !== 'busy') throw error;
            await new Promise(resolve => setTimeout(resolve, 25));
        }
    }
    throw new Error('slot never freed');
};

const waitDone = async (methods: ReturnType<typeof askMethods>, runId: string): Promise<State> => {
    for (let i = 0; i < 200; i += 1) {
        const state = (await methods['dou/ask/state']({ runId })) as State;
        if (state.status !== 'running') return state;
        await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('run did not finish');
};

describe('stream-json', () => {
    it('reads the session, assistant text and the result, and skips other lines', () => {
        expect(readStreamLine('{"type":"system","subtype":"init","session_id":"s1"}')).toEqual([
            { kind: 'session', sessionId: 's1' },
        ]);
        expect(
            readStreamLine(
                JSON.stringify({
                    type: 'assistant',
                    message: {
                        content: [{ type: 'text', text: 'a' }, { type: 'tool_use' }, { type: 'text', text: 'b' }],
                    },
                })
            )
        ).toEqual([{ kind: 'text', text: 'ab' }]);
        expect(
            readStreamLine('{"type":"result","subtype":"error_max_turns","is_error":true,"session_id":"s1"}')
        ).toEqual([{ kind: 'result', ok: false, text: '', sessionId: 's1' }]);
        expect(readStreamLine('{"type":"user"}')).toEqual([]);
        expect(readStreamLine('not json')).toEqual([]);
    });

    it('runs the fake Claude Code and turns its answer into text events', async () => {
        const { methods, activity } = methodsFor('summary');
        const started = (await methods['dou/ask/start']({
            kind: 'summary',
            prompt: '',
            target: { roomId: 'r1' },
        })) as { runId: string; conversationId: string };
        const state = await waitDone(methods, started.runId);
        expect(state).toEqual({
            status: 'done',
            events: [{ seq: 1, type: 'text', text: 'The room agreed to ship on Friday.' }],
        });
        const [call] = calls();
        expect(call.args).toContain('--session-id');
        expect(sessionOf(call)).toMatch(/^[0-9a-f-]{36}$/);
        expect(call.input).toContain('room id: r1');
        expect(call.cwd).toBe(join(dir, 'profile', 'ask', 'u1', 'work'));
        expect(activity.list()[0]).toMatchObject({ tool: 'ask:summary', kind: 'other', room: 'r1', ok: true });
        const after = (await methods['dou/ask/state']({ runId: started.runId, after: 1 })) as State;
        expect(after.events).toEqual([]);
    });
});

describe('drafts', () => {
    it('turns a dou-draft block into a draft and keeps the text around it', () => {
        const answer = 'Here.\n\n```dou-draft\n{"roomId":"r1","text":"Hi"}\n```\nBye.';
        expect(splitAnswer(answer)).toEqual([
            { type: 'text', text: 'Here.' },
            { type: 'draft', roomId: 'r1', text: 'Hi' },
            { type: 'text', text: 'Bye.' },
        ]);
    });

    it('keeps a block that is not a valid draft as text', () => {
        const broken = '```dou-draft\n{"roomId":"r1"}\n```';
        const notJson = 'A\n```dou-draft\nroomId: r1\n```';
        expect(splitAnswer(broken)).toEqual([{ type: 'text', text: broken }]);
        expect(splitAnswer(notJson)).toEqual([{ type: 'text', text: 'A\n\n```dou-draft\nroomId: r1\n```' }]);
        expect(splitAnswer('```dou-draft\n{"roomId":"r1","threadId":5,"text":"x"}\n```')[0].type).toBe('text');
    });

    it('gives a draft event from the fake Claude Code', async () => {
        const { methods } = methodsFor('draft');
        const { runId } = (await methods['dou/ask/start']({
            kind: 'reply_draft',
            prompt: 'say thanks',
            target: { roomId: 'r1', threadId: 'm9' },
        })) as { runId: string };
        const state = await waitDone(methods, runId);
        expect(state.status).toBe('done');
        expect(state.events).toEqual([
            { seq: 1, type: 'text', text: 'Here is a reply.' },
            { seq: 2, type: 'draft', roomId: 'r1', threadId: 'm9', text: 'Thanks, I will check today.' },
            { seq: 3, type: 'text', text: 'Short and polite.' },
        ]);
        expect(calls()[0].input).toContain('threadId "m9"');
    });
});

describe('draft rooms', () => {
    it('keeps a draft for another room than the target as text', async () => {
        const { methods } = methodsFor('other_room');
        const { runId } = (await methods['dou/ask/start']({
            kind: 'reply_draft',
            prompt: '',
            target: { roomId: 'r1' },
        })) as {
            runId: string;
        };
        const state = await waitDone(methods, runId);
        expect(state.events).toHaveLength(1);
        expect(state.events[0]).toMatchObject({ type: 'text' });
        expect(state.events[0].text).toContain('"roomId":"secret"');
    });

    it('checks the thread too when the target has one', () => {
        const draft = { type: 'draft' as const, roomId: 'r1', text: 'x' };
        expect(outsideTarget(draft, { roomId: 'r1' })).toBe(false);
        expect(outsideTarget(draft, { roomId: 'r1', threadId: 't1' })).toBe(true);
        expect(outsideTarget({ ...draft, threadId: 't1' }, { roomId: 'r1', threadId: 't1' })).toBe(false);
        expect(outsideTarget(draft, undefined)).toBe(false);
    });

    it('does not end a draft at a fence inside its text', () => {
        const answer = '```dou-draft\n{"roomId":"r1","text":"run ``` here"}\n```';
        expect(splitAnswer(answer)).toEqual([{ type: 'draft', roomId: 'r1', text: 'run ``` here' }]);
    });
});

describe('tools the agent gets', () => {
    const args = claudeArgs(MCP, { resume: false, id: 'c1' });

    it('starts the DoU server with the environment its command line carries', () => {
        const config = (line: McpLine) => {
            const at = claudeArgs(line, { resume: false, id: 'c1' });
            return JSON.parse(at[at.indexOf('--mcp-config') + 1] ?? '{}').mcpServers.dou;
        };
        expect(config(MCP)).not.toHaveProperty('env');
        expect(config({ ...MCP, env: { ELECTRON_RUN_AS_NODE: '1' } }).env).toEqual({ ELECTRON_RUN_AS_NODE: '1' });
    });
    const listAfter = (flag: string): string[] => {
        const from = args.indexOf(flag) + 1;
        const end = args.findIndex((arg, index) => index >= from && arg.startsWith('--'));
        return args.slice(from, end);
    };

    it('allows only DoU read tools and denies every post tool and settings_update', () => {
        const allowed = listAfter('--allowedTools');
        expect(allowed).toContain('mcp__dou__messages_read');
        expect(allowed).toContain('mcp__dou__thread_read');
        expect(allowed.every(tool => tool.startsWith('mcp__dou__'))).toBe(true);
        for (const tool of [
            ...POST_TOOL_NAMES,
            'settings_update',
            'events_wait',
            'socket_events',
            'screenshot',
            'logs_tail',
            'studio_get',
            'studio_set',
            'studio_events',
            'studio_push',
            'page_query',
            'page_click',
            'page_type',
            'page_key',
            'page_scroll',
            'page_eval',
        ]) {
            expect(allowed).not.toContain(`mcp__dou__${tool}`);
            expect(listAfter('--disallowedTools')).toContain(`mcp__dou__${tool}`);
        }
        expect(POST_TOOL_NAMES).toEqual(
            expect.arrayContaining(['message_send', 'thread_reply', 'mention_send', 'reaction_set', 'image_send'])
        );
    });

    it('gives no built-in tools, only this engine as MCP server, and stream-json output', () => {
        expect(args.slice(0, 4)).toEqual(['-p', '--output-format', 'stream-json', '--verbose']);
        expect(args[args.indexOf('--tools') + 1]).toBe('');
        expect(args).toContain('--strict-mcp-config');
        expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
        expect(JSON.parse(args[args.indexOf('--mcp-config') + 1])).toEqual({
            mcpServers: { dou: { command: '/opt/dou/bin/dou', args: ['mcp', '--profile', '/p'] } },
        });
        expect(args[args.indexOf('--permission-mode') + 1]).toBe('dontAsk');
        expect(args[args.indexOf('--append-system-prompt') + 1]).toBe(ASK_SYSTEM_PROMPT);
    });

    it('passes the same arguments to the fake Claude Code and drops CLAUDECODE', async () => {
        const { methods } = methodsFor('summary');
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'what is new?' })) as {
            runId: string;
        };
        await waitDone(methods, runId);
        const [call] = calls();
        const allowed = call.args.slice(
            call.args.indexOf('--allowedTools') + 1,
            call.args.indexOf('--disallowedTools')
        );
        expect(
            allowed.some(tool =>
                /message_send|thread_reply|mention_send|reaction_set|image_send|settings_update/.test(tool)
            )
        ).toBe(false);
        expect(call.claudecode).toBeNull();
    });
});

describe('runs', () => {
    it('resumes the same conversation with --resume', async () => {
        const { methods } = methodsFor('summary');
        const first = (await methods['dou/ask/start']({ kind: 'summary', prompt: '', target: { roomId: 'r1' } })) as {
            runId: string;
            conversationId: string;
        };
        await waitDone(methods, first.runId);
        const second = (await methods['dou/ask/start']({
            kind: 'free',
            prompt: 'shorter please',
            conversationId: first.conversationId,
        })) as { runId: string; conversationId: string };
        await waitDone(methods, second.runId);
        expect(second.conversationId).toBe(first.conversationId);
        const [one, two] = calls();
        expect(two.args[two.args.indexOf('--resume') + 1]).toBe(sessionOf(one));
        expect(two.args).not.toContain('--session-id');
    });

    it('refuses a second request with busy, and cancel ends the first', async () => {
        const { methods, activity } = methodsFor('hang');
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        await expect(methods['dou/ask/start']({ kind: 'free', prompt: 'y' })).rejects.toMatchObject({
            code: 'busy',
            message: 'busy',
        });
        await expect(methods['dou/ask/cancel']({ runId })).resolves.toEqual({});
        expect(((await methods['dou/ask/state']({ runId })) as State).status).toBe('cancelled');
        expect(activity.list()[0]).toMatchObject({ tool: 'ask:free', ok: false, error: 'cancelled' });
        const next = await startWhenFree(methods);
        await methods['dou/ask/cancel']({ runId: next.runId });
    });

    it('kills a cancelled process that ignores SIGTERM, and the next start waits for it to exit', async () => {
        const { methods } = methodsFor('stubborn', { graceMs: 100 });
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        await new Promise(resolve => setTimeout(resolve, 300));
        await methods['dou/ask/cancel']({ runId });
        const next = (await methods['dou/ask/start']({ kind: 'free', prompt: 'y' })) as { runId: string };
        await methods['dou/ask/cancel']({ runId: next.runId });
    });

    it('finishes on the result even when Claude Code does not exit', async () => {
        const { methods } = methodsFor('linger', { graceMs: 50, timeoutMs: 5_000 });
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        const state = await waitDone(methods, runId);
        expect(state).toEqual({ status: 'done', events: [{ seq: 1, type: 'text', text: 'Done early.' }] });
        const next = (await methods['dou/ask/start']({ kind: 'free', prompt: 'y' })) as { runId: string };
        await methods['dou/ask/cancel']({ runId: next.runId });
    });

    it('fails a run whose process cannot start and frees the slot', async () => {
        const { methods } = methodsFor('summary', {
            spawn: () => {
                throw new Error('spawn EACCES');
            },
        });
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        expect(await methods['dou/ask/state']({ runId })).toEqual({
            status: 'failed',
            events: [{ seq: 1, type: 'error', code: 'claude_failed', text: 'spawn EACCES' }],
        });
        await expect(methods['dou/ask/start']({ kind: 'free', prompt: 'y' })).resolves.toHaveProperty('runId');
    });

    it('fails a run that takes too long', async () => {
        const { methods } = methodsFor('hang', { timeoutMs: 100 });
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        const state = await waitDone(methods, runId);
        expect(state.status).toBe('failed');
        expect(state.events[0]).toMatchObject({ type: 'error', code: 'timeout' });
    });

    it('reports a crash with what Claude Code printed', async () => {
        const { methods } = methodsFor('crash');
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        const state = await waitDone(methods, runId);
        expect(state).toEqual({
            status: 'failed',
            events: [{ seq: 1, type: 'error', code: 'claude_failed', text: 'boom' }],
        });
    });

    it('reports a login error in the run as agent_unavailable', async () => {
        const { methods } = methodsFor('signed_out');
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        const state = await waitDone(methods, runId);
        expect(state.status).toBe('failed');
        expect(state.events[0]).toMatchObject({ type: 'error', code: 'agent_unavailable' });
    });
});

describe('agent_unavailable', () => {
    it('refuses to start when Claude Code is missing or signed out', async () => {
        const { methods } = methodsFor('summary', {
            available: async () => ({ ok: false, reason: 'not_installed' }),
        });
        await expect(methods['dou/ask/start']({ kind: 'free', prompt: 'x' })).rejects.toMatchObject({
            code: 'agent_unavailable',
            message: 'agent_unavailable',
        });
        expect(calls()).toEqual([]);
    });

    it('answers agent_unavailable when the dou program cannot be named', async () => {
        const methods = askMethods({
            profile: join(dir, 'profile'),
            stage: 'prod',
            user: () => me,
            host: {
                platform: 'darwin',
                home: dir,
                uid: 0,
                exec: async () => ({ code: 0, stdout: '', stderr: '' }),
                execPath: '/private/var/AppTranslocation/x/dou',
                argv1: undefined,
            },
            runner: { available: async () => ({ ok: true, path: fake }) },
        });
        await expect(methods['dou/ask/start']({ kind: 'free', prompt: 'x' })).rejects.toMatchObject({
            code: 'agent_unavailable',
            message: 'agent_unavailable',
        });
    });

    it("builds Claude's MCP line from the program the engine was given, refusing a translocated one", async () => {
        const host = (execPath: string) => ({
            platform: 'darwin' as const,
            home: dir,
            uid: 0,
            exec: async () => ({ code: 0, stdout: '', stderr: '' }),
            execPath,
            argv1: undefined,
        });
        const given = [
            '/usr/bin/env',
            'ELECTRON_RUN_AS_NODE=1',
            '/Applications/DoU.app/Contents/MacOS/DoU',
            '/x/main.mjs',
        ];
        const start = (execPath: string, program: string[]) =>
            askMethods({
                profile: join(dir, 'profile'),
                stage: 'prod',
                user: () => me,
                host: host(execPath),
                program,
                runner: { available: async () => ({ ok: true, path: fake }) },
            })['dou/ask/start']({ kind: 'free', prompt: 'x' });
        await expect(start('/private/var/AppTranslocation/x/DoU', given)).resolves.toBeDefined();
        await expect(
            start('/Applications/DoU.app/Contents/MacOS/DoU', ['/private/var/AppTranslocation/x/DoU'])
        ).rejects.toMatchObject({ code: 'agent_unavailable' });
    });

    it('checks the fake Claude Code for a login', async () => {
        await expect(checkClaude(fake)).resolves.toEqual({ ok: true, path: fake });
        const signedOut = (file: string, args: string[]) =>
            execFileResult('/usr/bin/env', ['FAKE_CLAUDE_SIGNED_OUT=1', file, ...args]);
        await expect(checkClaude(fake, signedOut)).resolves.toEqual({ ok: false, reason: 'signed_out' });
        await expect(checkClaude(findClaude([join(dir, 'missing')]))).resolves.toEqual({
            ok: false,
            reason: 'not_installed',
        });
        expect(findClaude([join(dir, 'missing'), fake])).toBe(fake);
    });
});

describe('Claude Code and Codex on Windows', () => {
    const NODE_SHIM = [
        '@ECHO off',
        'SETLOCAL',
        'IF EXIST "%dp0%\\node.exe" (',
        '  SET "_prog=%dp0%\\node.exe"',
        ') ELSE (',
        '  SET "_prog=node"',
        ')',
        'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*',
    ].join('\r\n');
    const NATIVE_SHIM = '@ECHO off\r\n"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*\r\n';
    const files = (present: Record<string, string>): ToolFiles => ({
        exists: path => path in present,
        read: path => present[path] ?? null,
    });

    it('looks for the .exe and the .cmd in PATH, ~/.local/bin and the npm folder', () => {
        const host = { path: '"C:\\Tools";', home: 'C:\\Users\\a', platform: 'win32' as const, appData: 'D:\\Roaming' };
        expect(claudeCandidates(host)).toEqual([
            'C:\\Tools\\claude.exe',
            'C:\\Tools\\claude.cmd',
            'C:\\Users\\a\\.local\\bin\\claude.exe',
            'C:\\Users\\a\\.local\\bin\\claude.cmd',
            'D:\\Roaming\\npm\\claude.exe',
            'D:\\Roaming\\npm\\claude.cmd',
        ]);
        expect(codexCandidates({ ...host, path: '', appData: undefined }).at(-1)).toBe(
            'C:\\Users\\a\\AppData\\Roaming\\npm\\codex.cmd'
        );
        expect(claudeCandidates({ path: '/bin', home: '/h', platform: 'darwin' })).toEqual([
            '/bin/claude',
            '/h/.local/bin/claude',
            '/h/.claude/local/claude',
            '/opt/homebrew/bin/claude',
            '/usr/local/bin/claude',
        ]);
    });

    it("runs a native npm shim's target directly", () => {
        const shim = 'D:\\Roaming\\npm\\claude.cmd';
        expect(commandFor(shim, ['--version'], 'win32', files({ [shim]: NATIVE_SHIM }))).toEqual([
            'D:\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe',
            ['--version'],
        ]);
    });

    it('runs a node npm shim as node.exe and its script, beside the shim first, then on PATH', () => {
        const shim = 'D:\\Roaming\\npm\\codex.cmd';
        const script = 'D:\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js';
        const nodePath = '"C:\\Program Files\\nodejs"';
        expect(launchOf(shim, 'win32', files({ [shim]: NODE_SHIM }), nodePath)).toBeNull();
        const onPath = files({ [shim]: NODE_SHIM, 'C:\\Program Files\\nodejs\\node.exe': '' });
        expect(launchOf(shim, 'win32', onPath, nodePath)).toEqual(['C:\\Program Files\\nodejs\\node.exe', script]);
        const beside = files({ [shim]: NODE_SHIM, 'D:\\Roaming\\npm\\node.exe': '' });
        expect(launchOf(shim, 'win32', beside, '')).toEqual(['D:\\Roaming\\npm\\node.exe', script]);
        const flagged = NODE_SHIM.replace('"%_prog%"  "', '"%_prog%" --no-warnings "');
        expect(launchOf(shim, 'win32', files({ [shim]: flagged, 'D:\\Roaming\\npm\\node.exe': '' }), '')).toEqual([
            'D:\\Roaming\\npm\\node.exe',
            '--no-warnings',
            script,
        ]);
    });

    it('refuses a .cmd that is not an npm shim, and leaves every other program alone', () => {
        expect(launchOf('D:\\x\\claude.cmd', 'win32', files({ 'D:\\x\\claude.cmd': '@echo hi' }), '')).toBeNull();
        expect(commandFor('D:\\x\\claude.cmd', [], 'win32', files({}))).toBeNull();
        expect(launchOf('C:\\a\\claude.exe', 'win32', files({}), '')).toEqual(['C:\\a\\claude.exe']);
        expect(commandFor('/usr/local/bin/claude', ['-p'], 'darwin')).toEqual(['/usr/local/bin/claude', ['-p']]);
    });
});

describe('requests', () => {
    it('checks kind, target and conversationId', () => {
        expect(() => askRequestOf({ kind: 'translate', prompt: 'x' })).toThrow('kind must be one of');
        expect(() => askRequestOf({ kind: 'free', prompt: ' ' })).toThrow('prompt is required');
        expect(() => askRequestOf({ kind: 'summary', target: { threadId: 't' } })).toThrow('target.roomId');
        expect(() => askRequestOf({ kind: 'summary', conversationId: '--help' })).toThrow('conversationId');
        expect(askRequestOf({ kind: 'summary', target: { roomId: 'r', threadId: null } })).toEqual({
            prompt: '',
            kind: 'summary',
            target: { roomId: 'r' },
        });
    });

    it('writes the target and the ask into the prompt', () => {
        const prompt = askPrompt({
            kind: 'reply_draft',
            prompt: 'agree politely',
            target: { roomId: 'r1', messageId: 'm2' },
        });
        expect(prompt).toContain('exactly one dou-draft block');
        expect(prompt).toContain('- room id: r1');
        expect(prompt).toContain('- message id: m2');
        expect(prompt).toContain('Use roomId "r1" in the draft.');
        expect(prompt.endsWith('The person asks:\nagree politely')).toBe(true);
        expect(askPrompt({ kind: 'summary', prompt: '' })).not.toContain('The person asks');
    });
});

const freshProfile = (): string => mkdtempSync(join(dir, 'profile-'));

const run = async (
    methods: Record<string, (input: unknown) => Promise<unknown>>,
    input: Record<string, unknown>
): Promise<{ runId: string; conversationId: string; state: State }> => {
    const started = (await methods['dou/ask/start'](input)) as { runId: string; conversationId: string };
    return { ...started, state: await waitDone(methods, started.runId) };
};

const modeOf = (path: string): number => statSync(path).mode & 0o777;

describe('result blocks', () => {
    it('reads a sources block, and keeps a broken one or an unknown kind as text', () => {
        const fence = (kind: string, body: string) => `\`\`\`dou-${kind}\n${body}\n\`\`\``;
        expect(
            splitAnswer(fence('sources', '{"items":[{"roomId":"r1","messageId":"m1","from":"Mina","at":"5"}]}'))
        ).toEqual([{ type: 'sources', items: [{ roomId: 'r1', messageId: 'm1', from: 'Mina', at: 5 }] }]);
        expect(splitAnswer(fence('sources', '{"items":[{"roomId":"r1","messageId":"m1"}]}'))).toEqual([
            { type: 'sources', items: [{ roomId: 'r1', messageId: 'm1', from: '', at: 0 }] },
        ]);
        for (const kept of [
            fence('sources', '{"items":[]}'),
            fence('sources', '{"items":[{"roomId":"r1"}]}'),
            fence('todo', '{"items":[{"text":"Call"}]}'),
            fence('reaction', '{"roomId":"r1","messageId":"m1","emoji":"👍"}'),
        ]) {
            expect(splitAnswer(kept)).toEqual([{ type: 'text', text: kept }]);
        }
    });

    it('gives a sources event from the fake Claude Code', async () => {
        const { methods } = methodsFor('sources', {}, freshProfile());
        const { state } = await run(methods, { kind: 'todo', prompt: '', scope: { rooms: ['r1'] } });
        expect(state.events).toEqual([
            { seq: 1, type: 'text', text: 'Mina asked for the report by Friday.' },
            { seq: 2, type: 'sources', items: [{ roomId: 'r1', messageId: 'm1', from: 'Mina', at: 1700000000000 }] },
        ]);
    });

    it('keeps a draft outside the scope rooms as text when there is no target', () => {
        const draft = { type: 'draft' as const, roomId: 'r2', text: 'x' };
        expect(outsideTarget(draft, undefined, { rooms: ['r1'] })).toBe(true);
        expect(outsideTarget({ ...draft, roomId: 'r1' }, undefined, { rooms: ['r1'] })).toBe(false);
        expect(outsideTarget(draft, undefined, {})).toBe(false);
    });
});

describe('prompts by kind', () => {
    const blocksOf: Record<AskKind, string[]> = {
        summary: ['dou-sources'],
        catch_up: ['dou-sources'],
        todo: ['dou-sources'],
        search: ['dou-sources'],
        reply_draft: ['dou-draft'],
        new_draft: ['dou-draft'],
        mention_ask: ['dou-draft'],
        react: [],
        free: [],
    };

    it.each(ASK_KINDS.map(kind => [kind]))('asks %s for its own blocks only', kind => {
        const prompt = askPrompt({ kind, prompt: 'x', target: { roomId: 'r1', messageId: 'm1' } });
        for (const block of ['dou-sources', 'dou-draft', 'dou-todo', 'dou-reaction']) {
            if (blocksOf[kind].includes(block)) expect(prompt).toContain(block);
            else expect(prompt).not.toContain(block);
        }
    });

    it('has a task for every kind the window offers, and the system prompt knows only two blocks', () => {
        expect(ASK_KINDS).toEqual([
            'summary',
            'catch_up',
            'todo',
            'search',
            'reply_draft',
            'new_draft',
            'mention_ask',
            'react',
            'free',
        ]);
        expect(askPrompt({ kind: 'todo', prompt: '' })).toContain('short list');
        expect(askPrompt({ kind: 'search', prompt: 'x' })).toContain('messages_search');
        expect(askPrompt({ kind: 'catch_up', prompt: '' })).toContain('unread_digest');
        expect(askPrompt({ kind: 'new_draft', prompt: 'x' })).toContain('without threadId');
        expect(askPrompt({ kind: 'mention_ask', prompt: 'x' })).toContain('by name at the start of the text');
        expect(askPrompt({ kind: 'react', prompt: '' })).toContain('You cannot add the reaction');
        expect(ASK_SYSTEM_PROMPT).toContain('dou-sources');
        expect(ASK_SYSTEM_PROMPT).not.toMatch(/dou-todo|dou-reaction|mentions/);
    });

    it('writes the scope rooms into the prompt', () => {
        const prompt = askPrompt({ kind: 'summary', prompt: '', scope: { rooms: ['r1', 'r2'] } });
        expect(prompt).toContain('Summarize the rooms in the scope');
        expect(prompt).toContain('- rooms (read only these): r1, r2');
        expect(askPrompt({ kind: 'new_draft', prompt: 'x', scope: { rooms: ['r1'] } })).toContain(
            'Use roomId "r1" in the draft.'
        );
    });

    it('checks the scope and the kinds that need words', () => {
        expect(() => askRequestOf({ kind: 'search', prompt: '' })).toThrow('prompt is required for a search');
        expect(() => askRequestOf({ kind: 'mention_ask', prompt: '' })).toThrow('prompt is required');
        expect(() => askRequestOf({ kind: 'todo', scope: { rooms: 'r1' } })).toThrow('scope.rooms');
        expect(() => askRequestOf({ kind: 'todo', scope: { people: ['u1'] } })).toThrow('scope takes only rooms');
        expect(() => askRequestOf({ kind: 'todo', scope: { period: 'today' } })).toThrow('scope takes only rooms');
        expect(askRequestOf({ kind: 'todo', scope: { rooms: ['r1', 'r1'] } })).toEqual({
            prompt: '',
            kind: 'todo',
            scope: { rooms: ['r1'] },
        });
        expect(() => askRequestOf({ kind: 'react', scope: {} })).toThrow('target message or a prompt');
        expect(askRequestOf({ kind: 'react', target: { roomId: 'r1', messageId: 'm1' } })).toEqual({
            prompt: '',
            kind: 'react',
            target: { roomId: 'r1', messageId: 'm1' },
        });
        expect(scopeOf({ rooms: [] })).toBeUndefined();
    });
});

describe('request history', () => {
    it('keeps each conversation in its own private file under the account', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('summary', {}, profile);
        const { conversationId } = await run(methods, {
            kind: 'summary',
            prompt: 'What did   the team decide about the launch date this week?',
            target: { roomId: 'r1' },
        });
        const folder = userDir(profile, 'u1');
        const file = join(folder, `${conversationId}.json`);
        expect(modeOf(join(profile, 'ask'))).toBe(0o700);
        expect(modeOf(folder)).toBe(0o700);
        expect(modeOf(workDir(profile, 'u1'))).toBe(0o700);
        expect(modeOf(file)).toBe(0o600);
        const list = (await methods['dou/ask/list']({})) as { items: Record<string, unknown>[] };
        expect(list.items).toEqual([
            {
                conversationId,
                title: 'What did the team decide about the launc',
                kind: 'summary',
                scope: { target: { roomId: 'r1' } },
                updatedAt: expect.any(Number),
                drafts: 0,
            },
        ]);
        const { conversation } = (await methods['dou/ask/get']({ conversationId })) as {
            conversation: { turns: Record<string, unknown>[] };
        };
        expect(conversation.turns).toEqual([
            expect.objectContaining({
                prompt: 'What did   the team decide about the launch date this week?',
                chips: { target: { roomId: 'r1' } },
                status: 'done',
                events: [{ seq: 1, type: 'text', text: 'The room agreed to ship on Friday.' }],
            }),
        ]);
    });

    it('numbers events across the turns of a conversation and resumes the same session', async () => {
        const { methods } = methodsFor('draft', {}, freshProfile());
        const first = await run(methods, { kind: 'reply_draft', prompt: '', target: { roomId: 'r1', threadId: 'm9' } });
        const second = await run(methods, {
            kind: 'reply_draft',
            prompt: 'warmer',
            target: { roomId: 'r1', threadId: 'm9' },
            conversationId: first.conversationId,
        });
        expect(first.state.events.map(event => event.seq)).toEqual([1, 2, 3]);
        expect(second.state.events.map(event => event.seq)).toEqual([4, 5, 6]);
        const [one, two] = calls();
        expect(two.args[two.args.indexOf('--resume') + 1]).toBe(sessionOf(one));
        const list = (await methods['dou/ask/list']({})) as { items: { drafts: number }[] };
        expect(list.items[0].drafts).toBe(2);
    });

    it('refuses to continue a conversation it does not have', async () => {
        const { methods } = methodsFor('summary', {}, freshProfile());
        await expect(
            methods['dou/ask/start']({
                kind: 'free',
                prompt: 'x',
                conversationId: '00000000-0000-4000-8000-000000000000',
            })
        ).rejects.toMatchObject({ code: 'not_found' });
        expect(calls()).toEqual([]);
    });

    it('renames a conversation and changes nothing else', async () => {
        const { methods } = methodsFor('summary', {}, freshProfile());
        const { conversationId } = await run(methods, { kind: 'free', prompt: 'first words' });
        await methods['dou/ask/update']({ conversationId, title: '  This week  ', pinned: true });
        await expect(methods['dou/ask/update']({ conversationId })).rejects.toThrow('title must be text');
        await expect(
            methods['dou/ask/update']({ conversationId: '00000000-0000-4000-8000-000000000000', title: 'x' })
        ).rejects.toMatchObject({ code: 'not_found' });
        const { conversation } = (await methods['dou/ask/get']({ conversationId })) as {
            conversation: Record<string, unknown>;
        };
        expect(conversation.title).toBe('This week');
        expect(conversation).not.toHaveProperty('pinned');
    });

    it('counts a draft the person sent as no longer waiting', async () => {
        const profile = freshProfile();
        const draft = methodsFor('draft', {}, profile);
        const { conversationId } = await run(draft.methods, {
            kind: 'reply_draft',
            prompt: '',
            target: { roomId: 'r1', threadId: 'm9' },
        });
        const drafts = async () =>
            ((await draft.methods['dou/ask/list']({})) as { items: { drafts: number }[] }).items[0].drafts;
        expect(await draft.service.posted({ roomId: 'r1' })).toBe(false);
        expect(await drafts()).toBe(1);
        expect(await draft.service.posted({ roomId: 'r1', threadId: 'm9' })).toBe(true);
        expect(await drafts()).toBe(0);
        const got = (await draft.methods['dou/ask/get']({ conversationId })) as {
            conversation: { turns: { events: Record<string, unknown>[] }[] };
        };
        expect(got.conversation.turns[0].events[1]).toMatchObject({ type: 'draft', sent: true });
    });

    it('deletes a conversation with its Claude Code transcript and nothing else', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('summary', {}, profile);
        const kept = await run(methods, { kind: 'free', prompt: 'keep me' });
        const gone = await run(methods, { kind: 'free', prompt: 'delete me' });
        const projects = join(claudeHome(), 'projects', projectKey(workDir(profile, 'u1')));
        const [keptCall, goneCall] = calls();
        expect(readdirSync(projects).sort()).toEqual(
            [`${sessionOf(keptCall)}.jsonl`, `${sessionOf(goneCall)}.jsonl`].sort()
        );
        await expect(methods['dou/ask/delete']({ conversationId: gone.conversationId })).resolves.toEqual({
            deleted: 1,
        });
        expect(readdirSync(projects)).toEqual([`${sessionOf(keptCall)}.jsonl`]);
        const list = (await methods['dou/ask/list']({})) as { items: { conversationId: string }[] };
        expect(list.items.map(entry => entry.conversationId)).toEqual([kept.conversationId]);
        await expect(methods['dou/ask/delete']({ conversationId: gone.conversationId })).resolves.toEqual({
            deleted: 0,
        });
    });

    it('deletes every conversation of the account with its transcripts', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('summary', {}, profile);
        await run(methods, { kind: 'free', prompt: 'one' });
        await run(methods, { kind: 'free', prompt: 'two' });
        me = { userId: 'u2', guest: false };
        await run(methods, { kind: 'free', prompt: 'other user' });
        me = { userId: 'u1', guest: false };
        await expect(methods['dou/ask/delete']({ all: true })).resolves.toEqual({ deleted: 2 });
        await expect(methods['dou/ask/list']({})).resolves.toEqual({ items: [] });
        expect(existsSync(join(claudeHome(), 'projects', projectKey(workDir(profile, 'u1'))))).toBe(false);
        expect(historyStore(userDir(profile, 'u2')).ids()).toHaveLength(1);
        await expect(methods['dou/ask/delete']({})).rejects.toMatchObject({ code: 'bad_params' });
    });

    it('refuses to delete one or all with busy while a request runs, and deletes others', async () => {
        const profile = freshProfile();
        const done = methodsFor('summary', {}, profile);
        const other = await run(done.methods, { kind: 'free', prompt: 'finished' });
        const { methods } = methodsFor('hang', { graceMs: 50 }, profile);
        const { runId, conversationId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as {
            runId: string;
            conversationId: string;
        };
        await expect(methods['dou/ask/delete']({ conversationId })).rejects.toMatchObject({ code: 'busy' });
        await expect(methods['dou/ask/delete']({ all: true })).rejects.toMatchObject({ code: 'busy' });
        await expect(methods['dou/ask/delete']({ conversationId: other.conversationId })).resolves.toEqual({
            deleted: 1,
        });
        await methods['dou/ask/cancel']({ runId });
        await expect(methods['dou/ask/delete']({ conversationId })).resolves.toEqual({ deleted: 1 });
    });

    it('clears the activity log on logout and counts it first', async () => {
        const { methods, activity } = methodsFor('summary', {}, freshProfile());
        await run(methods, { kind: 'free', prompt: 'x' });
        activity.record({ at: 1, tool: 'messages_read', kind: 'read', ok: true });
        await expect(methods['dou/session/logout']({ dryRun: true })).resolves.toMatchObject({ activity: 2 });
        expect(activity.list()).toHaveLength(2);
        await expect(methods['dou/session/logout']({})).resolves.toMatchObject({ activity: 2, done: true });
        expect(activity.list()).toEqual([]);
    });

    it('counts the entry of the request that logout stops', async () => {
        const { methods, activity } = methodsFor('hang', { graceMs: 100 }, freshProfile());
        await methods['dou/ask/start']({ kind: 'free', prompt: 'x' });
        await expect(methods['dou/session/logout']({})).resolves.toMatchObject({ activity: 1, done: true });
        expect(activity.list()).toEqual([]);
    });

    it('pages the list newest first, without skipping conversations that share a time', () => {
        const at = (n: number, updatedAt: number, title: string) => ({
            version: 1 as const,
            conversationId: `00000000-0000-4000-8000-00000000000${n}`,
            title,
            kind: 'free' as const,
            scope: {},
            createdAt: updatedAt,
            updatedAt,
            session: { id: 's', started: true, workDir: '/w' },
            turns: [],
        });
        const all = [at(1, 10, 'Alpha'), at(4, 30, 'Gamma'), at(2, 20, 'Beta'), at(3, 20, 'Beta two')];
        const page = listConversations(all, listQueryOf({ limit: 2 }));
        expect(page.items.map(item => item.title)).toEqual(['Gamma', 'Beta']);
        expect(page.next).toBe('20_00000000-0000-4000-8000-000000000002');
        const rest = listConversations(all, listQueryOf({ before: page.next }));
        expect(rest.items.map(item => item.title)).toEqual(['Beta two', 'Alpha']);
        expect(rest).not.toHaveProperty('next');
        expect(() => listQueryOf({ limit: 0 })).toThrow('limit');
        expect(() => listQueryOf({ before: 20 })).toThrow('before');
        expect(markPosted(all, { roomId: 'r1' })).toBeNull();
        expect(titleOf('')).toBe('');
    });

    it('shows a turn left running by an earlier engine as failed', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('summary', {}, profile);
        const { conversationId } = await run(methods, { kind: 'free', prompt: 'x' });
        const store = historyStore(userDir(profile, 'u1'));
        store.update(conversationId, conversation => {
            conversation.turns[0].status = 'running';
        });
        const restarted = methodsFor('summary', {}, profile).methods;
        const { conversation } = (await restarted['dou/ask/get']({ conversationId })) as {
            conversation: { turns: { status: string }[] };
        };
        expect(conversation.turns[0].status).toBe('failed');
    });

    it('stops a request when the account changes, keeps its result from the old history, and hides the run', async () => {
        const profile = freshProfile();
        const earlier = await run(methodsFor('summary', {}, profile).methods, { kind: 'free', prompt: 'first' });
        const { methods } = methodsFor('hang', { graceMs: 50 }, profile);
        const { runId, conversationId } = (await methods['dou/ask/start']({
            kind: 'free',
            prompt: 'x',
            conversationId: earlier.conversationId,
        })) as { runId: string; conversationId: string };
        await new Promise(resolve => setTimeout(resolve, 200));
        me = { userId: 'u2', guest: false };
        await expect(methods['dou/ask/state']({ runId })).rejects.toMatchObject({ code: 'not_found' });
        await expect(methods['dou/ask/cancel']({ runId })).rejects.toMatchObject({ code: 'not_found' });
        const turn = historyStore(userDir(profile, 'u1')).read(conversationId)?.turns[1];
        expect(turn?.status).toBe('failed');
        expect(turn?.events).toEqual([expect.objectContaining({ seq: 2, type: 'error', code: 'session_changed' })]);
        await expect(methods['dou/ask/start']({ kind: 'free', prompt: 'y' })).resolves.toHaveProperty('runId');
        await methods['dou/session/logout']({});
    });

    it('does not bring back a conversation deleted while its next request was starting', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('linger', { graceMs: 300, timeoutMs: 5_000 }, profile);
        const { conversationId } = await run(methods, { kind: 'free', prompt: 'first' });
        const next = methods['dou/ask/start']({ kind: 'free', prompt: 'again', conversationId });
        await methods['dou/ask/delete']({ conversationId });
        await expect(next).rejects.toMatchObject({ code: 'not_found' });
        expect(historyStore(userDir(profile, 'u1')).read(conversationId)).toBeNull();
        await new Promise(resolve => setTimeout(resolve, 700));
    });

    it('answers not_signed_in to a start without an account, and an empty list', async () => {
        const { methods } = methodsFor('summary', {}, freshProfile());
        me = { userId: null, guest: false };
        await expect(methods['dou/ask/start']({ kind: 'free', prompt: 'x' })).rejects.toMatchObject({
            code: 'not_signed_in',
        });
        await expect(methods['dou/ask/list']({})).resolves.toEqual({ items: [] });
    });

    it('keeps each account to its own history', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('summary', {}, profile);
        await run(methods, { kind: 'free', prompt: 'mine' });
        me = { userId: 'u2', guest: false };
        await expect(methods['dou/ask/list']({})).resolves.toEqual({ items: [] });
        expect(historyStore(userDir(profile, 'u1')).ids()).toHaveLength(1);
    });
});

describe('dou/session/logout', () => {
    it('counts first, then deletes every history and transcript of this profile, and keeps the rest', async () => {
        const profile = freshProfile();
        const settingsFile = join(profile, 'settings.json');
        writeFileSync(settingsFile, '{"tier":"write"}');
        const { methods } = methodsFor('summary', {}, profile);
        await run(methods, { kind: 'free', prompt: 'one' });
        await run(methods, { kind: 'free', prompt: 'two' });
        me = { userId: 'u2', guest: false };
        await run(methods, { kind: 'free', prompt: 'same person in another cloud' });
        const legacy = join(claudeHome(), 'projects', projectKey(join(profile, 'ask')));
        mkdirSync(legacy, { recursive: true });
        writeFileSync(join(legacy, 'old.jsonl'), '{}');
        const otherProject = join(claudeHome(), 'projects', '-somewhere-else');
        mkdirSync(otherProject, { recursive: true });
        writeFileSync(join(otherProject, 'x.jsonl'), '{}');

        const before = signOuts;
        await expect(methods['dou/session/logout']({ dryRun: true })).resolves.toEqual({
            history: 3,
            routines: 0,
            transcripts: 4,
            activity: 3,
            done: false,
        });
        expect(existsSync(userDir(profile, 'u1'))).toBe(true);
        expect(signOuts).toBe(before);

        await expect(methods['dou/session/logout']({})).resolves.toEqual({
            history: 3,
            routines: 0,
            transcripts: 4,
            activity: 3,
            done: true,
        });
        expect(signOuts).toBe(before + 1);
        expect(existsSync(join(profile, 'ask'))).toBe(false);
        for (const id of ['u1', 'u2']) {
            expect(existsSync(join(claudeHome(), 'projects', projectKey(workDir(profile, id))))).toBe(false);
        }
        expect(existsSync(legacy)).toBe(false);
        expect(readFileSync(settingsFile, 'utf8')).toBe('{"tier":"write"}');
        expect(existsSync(join(otherProject, 'x.jsonl'))).toBe(true);
    });

    it('deletes the same files for dou logout in a terminal', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('summary', {}, profile);
        await run(methods, { kind: 'free', prompt: 'x' });
        writeFileSync(join(profile, 'settings.json'), '{}');
        const projects = join(claudeHome(), 'projects', projectKey(workDir(profile, 'u1')));
        expect(existsSync(projects)).toBe(true);
        clearAskFiles(profile, { CLAUDE_CONFIG_DIR: claudeHome() });
        expect(existsSync(join(profile, 'ask'))).toBe(false);
        expect(existsSync(projects)).toBe(false);
        expect(existsSync(join(profile, 'settings.json'))).toBe(true);
    });

    it('stops a running request before it deletes', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('hang', { graceMs: 50 }, profile);
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        await new Promise(resolve => setTimeout(resolve, 200));
        await methods['dou/session/logout']({});
        expect(existsSync(userDir(profile, 'u1'))).toBe(false);
        await expect(methods['dou/ask/state']({ runId })).rejects.toMatchObject({ code: 'not_found' });
    });

    it('signs out even with no account and nothing to delete', async () => {
        const { methods } = methodsFor('summary', {}, freshProfile());
        me = { userId: null, guest: false };
        const before = signOuts;
        await expect(methods['dou/session/logout']({})).resolves.toEqual({
            history: 0,
            routines: 0,
            transcripts: 0,
            activity: 0,
            done: true,
        });
        expect(signOuts).toBe(before + 1);
    });
});

describe('guest to account', () => {
    it('moves the guest history to the account and starts a new Claude Code session there', async () => {
        const profile = freshProfile();
        me = { userId: 'g1', guest: true };
        const { methods } = methodsFor('summary', {}, profile);
        const { conversationId } = await run(methods, { kind: 'free', prompt: 'as a guest' });
        const guestProjects = join(claudeHome(), 'projects', projectKey(workDir(profile, 'g1')));
        expect(existsSync(guestProjects)).toBe(true);

        me = { userId: 'u1', guest: false };
        const list = (await methods['dou/ask/list']({})) as { items: { conversationId: string }[] };
        expect(list.items.map(item => item.conversationId)).toEqual([conversationId]);
        expect(existsSync(userDir(profile, 'g1'))).toBe(false);
        expect(existsSync(guestProjects)).toBe(false);
        expect(modeOf(join(userDir(profile, 'u1'), `${conversationId}.json`))).toBe(0o600);

        await run(methods, { kind: 'free', prompt: 'as the account', conversationId });
        const [guestCall, accountCall] = calls();
        expect(accountCall.args).toContain('--session-id');
        expect(sessionOf(accountCall)).not.toBe(sessionOf(guestCall));
        expect(accountCall.cwd).toBe(workDir(profile, 'u1'));
    });

    it('remembers the guest across an engine restart', async () => {
        const profile = freshProfile();
        me = { userId: 'g2', guest: true };
        await run(methodsFor('summary', {}, profile).methods, { kind: 'free', prompt: 'before restart' });
        me = { userId: 'u3', guest: false };
        const restarted = methodsFor('summary', {}, profile).methods;
        const list = (await restarted['dou/ask/list']({})) as { items: unknown[] };
        expect(list.items).toHaveLength(1);
    });

    it('does not move one account history into another', async () => {
        const profile = freshProfile();
        const { methods } = methodsFor('summary', {}, profile);
        await run(methods, { kind: 'free', prompt: 'account one' });
        me = { userId: 'u4', guest: false };
        await expect(methods['dou/ask/list']({})).resolves.toEqual({ items: [] });
        expect(existsSync(userDir(profile, 'u1'))).toBe(true);
    });
});
