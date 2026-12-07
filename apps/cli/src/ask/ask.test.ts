import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { POST_TOOL_NAMES } from '@chatic/agent-tools';

import { createActivityLog } from '../mcp/activity';
import { checkClaude, execFileResult, findClaude } from './claudeBinary';
import { splitAnswer } from './drafts';
import { askMethods, askRequestOf, askRpcMethods, engineAskRunner } from './methods';
import { ASK_SYSTEM_PROMPT, askPrompt } from './prompts';
import { claudeArgs, outsideTarget } from './runner';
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

beforeEach(() => writeFileSync(log, ''));

const calls = (): { args: string[]; input: string; cwd: string; claudecode: string | null }[] =>
    readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(line => JSON.parse(line));

const MCP = { command: '/opt/dou/bin/dou', args: ['mcp', '--profile', '/p'] };

const methodsFor = (mode: string, extra: Record<string, unknown> = {}) => {
    const activity = createActivityLog();
    const methods = askMethods({
        profile: join(dir, 'profile'),
        stage: 'prod',
        activity,
        runner: {
            mcp: () => MCP,
            available: async () => ({ ok: true, path: fake }),
            env: { ...process.env, FAKE_CLAUDE_MODE: mode, FAKE_CLAUDE_LOG: log, CLAUDECODE: '1' },
            ...extra,
        },
    });
    return { methods, activity };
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
        expect(call.args[call.args.indexOf('--session-id') + 1]).toBe(started.conversationId);
        expect(call.input).toContain('room id: r1');
        expect(call.cwd).toBe(join(dir, 'profile', 'ask'));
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
        for (const tool of [...POST_TOOL_NAMES, 'settings_update', 'events_wait', 'screenshot', 'logs_tail']) {
            expect(allowed).not.toContain(`mcp__dou__${tool}`);
            expect(listAfter('--disallowedTools')).toContain(`mcp__dou__${tool}`);
        }
        expect(POST_TOOL_NAMES).toEqual(
            expect.arrayContaining(['message_send', 'thread_reply', 'mention_send', 'reaction_set'])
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
            allowed.some(tool => /message_send|thread_reply|mention_send|reaction_set|settings_update/.test(tool))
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
        const [, call] = calls();
        expect(call.args[call.args.indexOf('--resume') + 1]).toBe(first.conversationId);
        expect(call.args).not.toContain('--session-id');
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
        const prompt = askPrompt('reply_draft', 'agree politely', { roomId: 'r1', messageId: 'm2' });
        expect(prompt).toContain('exactly one draft block');
        expect(prompt).toContain('- room id: r1');
        expect(prompt).toContain('- message id: m2');
        expect(prompt).toContain('Use roomId "r1" in the draft.');
        expect(prompt.endsWith('The person asks:\nagree politely')).toBe(true);
        expect(askPrompt('summary', '')).not.toContain('The person asks');
    });
});

describe('busy', () => {
    it('is true from a start until the process has exited, so a cloud or place switch can wait', async () => {
        const runner = engineAskRunner({
            profile: join(dir, 'profile'),
            stage: 'prod',
            runner: {
                mcp: () => MCP,
                available: async () => ({ ok: true, path: fake }),
                env: { ...process.env, FAKE_CLAUDE_MODE: 'hang', FAKE_CLAUDE_LOG: log },
            },
        });
        const methods = askRpcMethods(runner);
        expect(runner.busy()).toBe(false);
        const { runId } = (await methods['dou/ask/start']({ kind: 'free', prompt: 'x' })) as { runId: string };
        expect(runner.busy()).toBe(true);
        await methods['dou/ask/cancel']({ runId });
        for (let i = 0; i < 200 && runner.busy(); i += 1) await new Promise(resolve => setTimeout(resolve, 25));
        expect(runner.busy()).toBe(false);
    });
});
