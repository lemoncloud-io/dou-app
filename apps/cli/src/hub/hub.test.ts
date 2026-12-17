import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import type { Server, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { AgentToolError } from '@chatic/agent-tools';

import { createHub, HUB_TOOLS, tagNotification, withProfileParam } from './hub';
import type { EngineStarter } from './engineStart';
import type { Hub } from './hub';
import { HUB_ASK_TOOLS, HUB_READ_TOOLS } from './names';
import { readDefault, rootsFor, writeName } from '../profile/folders';

interface FakeEngine {
    dir: string;
    calls: { name: string; arguments: Record<string, unknown> }[];
    push(text: string): void;
    raw(line: string): void;
    connected(): number;
    close(): Promise<void>;
}

const startEngine = (dir: string, delayMs = 0): Promise<FakeEngine> => {
    mkdirSync(dir, { recursive: true });
    const calls: FakeEngine['calls'] = [];
    const sockets: Socket[] = [];
    const server: Server = createServer(socket => {
        sockets.push(socket);
        let buffer = '';
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string) => {
            buffer += chunk;
            let end = buffer.indexOf('\n');
            while (end >= 0) {
                const message = JSON.parse(buffer.slice(0, end)) as Record<string, unknown>;
                buffer = buffer.slice(end + 1);
                end = buffer.indexOf('\n');
                if (!('id' in message)) continue;
                const params = (message.params ?? {}) as Record<string, unknown>;
                const answer = (result: unknown): void => {
                    setTimeout(
                        () => socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n`),
                        delayMs
                    );
                };
                if (message.method === 'initialize') answer({ instructions: 'DoU is a chat app.' });
                else if (message.method === 'tools/list') {
                    answer({
                        tools: [
                            {
                                name: 'message_send',
                                description: 'Sends text.',
                                inputSchema: { type: 'object', properties: { channelId: { type: 'string' } } },
                            },
                            {
                                name: 'window_set',
                                description: 'The harness copy, listed by every engine.',
                                inputSchema: { type: 'object', properties: { area: { type: 'string' } } },
                            },
                        ],
                    });
                } else if (message.method === 'tools/call') {
                    calls.push(params as FakeEngine['calls'][number]);
                    answer({ content: [{ type: 'text', text: JSON.stringify({ from: basename(dir) }) }] });
                } else if (message.method === 'dou/status') {
                    answer({ signedIn: true, guest: false, userName: basename(dir) });
                } else if (message.method === 'dou/activity') {
                    answer({
                        entries: [
                            { id: `${basename(dir)}-1`, at: basename(dir) === 'prod' ? 10 : 20, tool: 'rooms_list' },
                        ],
                    });
                } else if (message.method === 'dou/session/guest') answer({ guest: true });
                else answer({});
            }
        });
    });
    return new Promise(resolve =>
        server.listen(join(dir, 'mcp.sock'), () =>
            resolve({
                dir,
                calls,
                push: text =>
                    sockets.forEach(socket =>
                        socket.write(
                            `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/claude/channel', params: { content: text, meta: { kind: 'mention' } } })}\n`
                        )
                    ),
                raw: line => sockets.forEach(socket => socket.write(`${line}\n`)),
                connected: () => sockets.filter(socket => !socket.closed).length,
                close: () =>
                    new Promise(done => {
                        sockets.forEach(socket => socket.destroy());
                        server.close(() => done());
                    }),
            })
        )
    );
};

const startStudio = (dir: string, profiles: () => string[], splits: unknown[] = []): Promise<() => Promise<void>> => {
    const server: Server = createServer(socket => {
        let buffer = '';
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string) => {
            buffer += chunk;
            let end = buffer.indexOf('\n');
            while (end >= 0) {
                const message = JSON.parse(buffer.slice(0, end)) as Record<string, unknown>;
                buffer = buffer.slice(end + 1);
                end = buffer.indexOf('\n');
                if (message.method === 'profiles.split') splits.push(message.params);
                if (message.method === 'window.place') splits.push({ place: message.params });
                const result =
                    message.method === 'profiles.list'
                        ? {
                              profiles: profiles().map(entry => ({ dir: entry })),
                              panes: profiles().slice(0, 1),
                              rev: 7,
                              arrangement: { direction: 'row', weights: [1], preset: 'single' },
                          }
                        : {};
                socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: message.id, result })}\n`);
            }
        });
    });
    return new Promise(resolve =>
        server.listen(join(dir, 'shell.sock'), () => resolve(() => new Promise(done => server.close(() => done()))))
    );
};

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

const listenAsStudio = (dir: string): Promise<Server> =>
    new Promise(resolve => {
        const server = createServer(socket => {
            socket.setEncoding('utf8');
            socket.on('data', (chunk: string) => {
                const request = JSON.parse(chunk.split('\n')[0] ?? '{}') as { id?: unknown };
                socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, result: {} })}\n`);
            });
        });
        server.listen(join(dir, 'shell.sock'), () => resolve(server));
    });

describe('the MCP hub', () => {
    let root: string;
    let home: string;
    let engines: FakeEngine[];
    let sent: Record<string, unknown>[];
    let hub: Hub;
    let next: number;

    const call = async (method: string, params: unknown = {}): Promise<Record<string, unknown>> => {
        const id = next++;
        await hub.handle(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
        const found = sent.find(message => message.id === id);
        if (!found) throw new Error(`no answer to ${method}`);
        return found;
    };

    const tool = async (
        name: string,
        args: Record<string, unknown> = {}
    ): Promise<{ isError?: boolean; body: any }> => {
        const answer = (await call('tools/call', { name, arguments: args })).result as {
            isError?: boolean;
            content: { text: string }[];
        };
        return { isError: answer.isError, body: JSON.parse(answer.content[0]?.text ?? 'null') };
    };

    const spawnInto = async (dir: string): Promise<'spawned'> => {
        rmSync(join(dir, 'mcp.sock'), { force: true });
        engines.push(await startEngine(dir));
        return 'spawned';
    };

    const makeHub = (starter: EngineStarter = { start: spawnInto }, firstListWaitMs = 5_000) =>
        createHub({
            roots: rootsFor(root, 'prod'),
            home,
            version: 'test',
            starter,
            send: line => sent.push(JSON.parse(line) as Record<string, unknown>),
            rescanMs: 60_000,
            firstListWaitMs,
        });

    beforeEach(async () => {
        root = mkdtempSync(join(tmpdir(), 'dou-hub-'));
        home = join(root, '.dou', 'prod');
        engines = [await startEngine(home), await startEngine(join(root, '.dou', 'prod-2'), 30)];
        mkdirSync(join(root, '.dou', 'dev-2'));
        sent = [];
        next = 1;
        hub = makeHub();
        await call('initialize', { protocolVersion: '2025-06-18' });
    });

    afterEach(async () => {
        hub.dispose();
        await Promise.all(engines.map(engine => engine.close()));
        rmSync(root, { recursive: true, force: true });
    });

    it('lists the engine tools with a profile argument, then its own tools', async () => {
        const { tools } = (await call('tools/list')).result as { tools: { name: string; inputSchema: any }[] };
        expect(tools.map(entry => entry.name)).toEqual(['message_send', ...HUB_TOOLS.map(entry => entry.name)]);
        expect(Object.keys(tools[0]?.inputSchema.properties)).toEqual(['channelId', 'profile']);
        const init = sent[0]?.result as { instructions: string; capabilities: Record<string, unknown> };
        expect(init.instructions).toMatch(/^DoU is a chat app\. This server reaches every DoU profile/);
        expect(init.capabilities).toEqual({ tools: { listChanged: true }, experimental: { 'claude/channel': {} } });
    });

    it('routes a call to the default profile, or to the one named, without the profile argument', async () => {
        expect((await tool('message_send', { channelId: 'r1' })).body).toEqual({ from: 'prod' });
        expect((await tool('message_send', { channelId: 'r1', profile: 'prod-2' })).body).toEqual({ from: 'prod-2' });
        writeName(join(root, '.dou', 'prod-2'), 'Pong C');
        expect((await tool('message_send', { channelId: 'r2', profile: 'pong c' })).body).toEqual({ from: 'prod-2' });
        expect(engines[1]?.calls).toEqual([
            { name: 'message_send', arguments: { channelId: 'r1' } },
            { name: 'message_send', arguments: { channelId: 'r2' } },
        ]);
        const unknown = await tool('message_send', { profile: 'prod-9' });
        expect(unknown).toMatchObject({ isError: true, body: { code: 'unknown_profile' } });
    });

    it('finds a profile DoU Studio started showing after the hub last asked it', async () => {
        hub.dispose();
        const side = join(root, 'elsewhere', 'side');
        engines.push(await startEngine(side));
        const shown: string[] = [];
        const splits: unknown[] = [];
        const closeStudio = await startStudio(home, () => shown, splits);
        try {
            hub = makeHub();
            await call('initialize', {});
            shown.push(side);
            expect((await tool('message_send', { profile: side })).body).toEqual({ from: 'side' });
            expect((await tool('message_send', { profile: 'side' })).body).toEqual({ from: 'side' });
            const missing = await tool('message_send', { profile: join(root, 'elsewhere', 'gone') });
            expect(missing).toMatchObject({ isError: true, body: { code: 'unknown_profile' } });
            const later = join(root, 'elsewhere', 'later');
            shown.push(later);
            const split = await tool('split_set', { profiles: ['side', later] });
            expect(split).toEqual({ isError: undefined, body: {} });
            expect(splits).toEqual([{ dirs: [side, later] }]);
        } finally {
            await closeStudio();
        }
    });

    it('lays out panes by preset or weights, places the window, and passes the screen rev', async () => {
        hub.dispose();
        const side = join(root, 'elsewhere', 'side');
        engines.push(await startEngine(side));
        const splits: unknown[] = [];
        const closeStudio = await startStudio(home, () => [side], splits);
        try {
            hub = makeHub();
            await call('initialize', {});
            const listed = (await tool('profiles_list')).body as { screen: Record<string, unknown> };
            expect(listed.screen).toMatchObject({ rev: 7, panes: [side], arrangement: { preset: 'single' } });
            await tool('split_set', { preset: 'two-one', rev: 7 });
            await tool('split_set', { profiles: ['side'], weights: [1], direction: 'column' });
            await tool('split_set', { weights: [2, 1] });
            await tool('window_set', { area: 'right', rev: 7 });
            await tool('window_set', { area: 'center' });
            expect(splits).toEqual([
                { preset: 'two-one', rev: 7 },
                { dirs: [side], weights: [1], direction: 'column' },
                { weights: [2, 1] },
                { place: { area: 'right', rev: 7 } },
                { place: { area: 'center' } },
            ]);
            for (const args of [
                {},
                { preset: 'diagonal' },
                { preset: 'halves', weights: [1, 1] },
                { weights: [0, 1] },
                { weights: [1, 1, 1, 1, 1] },
                { direction: 'up' },
                { preset: 'halves', rev: -1 },
                { preset: 'halves', rev: 1.5 },
            ]) {
                expect([args, (await tool('split_set', args)).body.code]).toEqual([args, 'bad_params']);
            }
            expect((await tool('window_set', { area: 'top' })).body.code).toBe('bad_params');
            expect((await tool('window_set', {})).body.code).toBe('bad_params');
            expect((await tool('profile_show', { profile: 'side', rev: 'x' })).body.code).toBe('bad_params');
            expect(splits).toHaveLength(5);
        } finally {
            await closeStudio();
        }
    });

    it('answers calls to several profiles at the same time', async () => {
        const slow = tool('message_send', { profile: 'prod-2' });
        const fast = tool('message_send', { profile: 'prod' });
        const order: string[] = [];
        await Promise.all([slow.then(() => order.push('prod-2')), fast.then(() => order.push('prod'))]);
        expect(order).toEqual(['prod', 'prod-2']);
    });

    it('changes the default profile and keeps it in hub.json', async () => {
        expect((await tool('profile_update', { profile: 'prod-2', default: true })).body).toEqual({
            profile: 'prod-2',
            default: true,
        });
        expect(readDefault(home)).toBe(join(root, '.dou', 'prod-2'));
        expect((await tool('message_send')).body).toEqual({ from: 'prod-2' });
        const listed = (await tool('profiles_list')).body as { profiles: { profile: string; default: boolean }[] };
        expect(listed.profiles.map(entry => [entry.profile, entry.default])).toEqual([
            ['prod', false],
            ['prod-2', true],
        ]);
    });

    it('lists each profile with its engine and account, and no dev folders', async () => {
        const { profiles, studio } = (await tool('profiles_list')).body;
        expect(studio).toBe(false);
        expect(profiles[0]).toMatchObject({
            profile: 'prod',
            name: 'Default profile',
            default: true,
            engine: 'running',
            account: { signedIn: true, userName: 'prod' },
            studio: { hosted: false },
        });
        expect(profiles[1]).toMatchObject({ profile: 'prod-2', name: 'Profile 2', engine: 'running' });
        expect(profiles).toHaveLength(2);
    });

    it('passes on channel notifications from every profile, marked with the profile', async () => {
        await tool('profiles_list');
        engines[1]?.push('Pong C mentioned you');
        await new Promise(resolve => setTimeout(resolve, 50));
        const pushed = sent.find(message => message.method === 'notifications/claude/channel');
        expect(pushed?.params).toEqual({
            content: '[Profile 2 · prod-2] Pong C mentioned you',
            meta: { kind: 'mention', profile: 'prod-2' },
        });
    });

    it("keeps the local apps' event notifications away from Claude", async () => {
        await tool('profiles_list');
        engines[1]?.raw(
            JSON.stringify({
                jsonrpc: '2.0',
                method: 'notifications/dou/event',
                params: { stream: 'rooms', seq: 1, at: 1, data: {} },
            })
        );
        engines[1]?.push('after');
        await new Promise(resolve => setTimeout(resolve, 50));
        expect(sent.some(message => message.method === 'notifications/dou/event')).toBe(false);
        expect(sent.some(message => message.method === 'notifications/claude/channel')).toBe(true);
    });

    it('creates the next numbered profile, starts its engine and signs it in as a guest', async () => {
        const created = (await tool('profile_create', { name: 'Ping B' })).body;
        expect(created).toEqual({
            profile: 'prod-3',
            dir: join(root, '.dou', 'prod-3'),
            name: 'Ping B',
            kind: 'dou-web',
            stage: 'prod',
            via: 'spawned',
            default: false,
            signedIn: true,
        });
        expect(readFileSync(join(root, '.dou', 'prod-3', 'stage'), 'utf8')).toBe('prod\n');
        expect((await tool('message_send', { profile: 'Ping B' })).body).toEqual({ from: 'prod-3' });
        const app = (await tool('profile_create', { name: 'Pay', kind: 'mini-app' })).body;
        expect(app).toMatchObject({ profile: 'prod-4', kind: 'mini-app' });
        expect(JSON.parse(readFileSync(join(root, '.dou', 'prod-4', 'profile.json'), 'utf8'))).toEqual({
            name: 'Pay',
            kind: 'mini-app',
        });
    });

    it('opens a profile of the other stage or on a source only through DoU Studio', async () => {
        const otherStage = await tool('profile_create', { stage: 'dev' });
        expect(otherStage).toMatchObject({ isError: true, body: { code: 'shell_unavailable' } });
        const onSource = await tool('profile_create', { source: 'http://localhost:5003' });
        expect(onSource).toMatchObject({ isError: true, body: { code: 'shell_unavailable' } });
        expect(existsSync(join(root, '.dou', 'dev-3'))).toBe(false);
        expect(existsSync(join(root, '.dou', 'prod-3'))).toBe(false);
    });

    it('refuses a stage or source it cannot read', async () => {
        expect((await tool('profile_create', { stage: 'staging' })).body.code).toBe('bad_params');
        expect((await tool('profile_create', { source: 1 })).body.code).toBe('bad_params');
        expect((await tool('profile_create', { kind: 'plugin' })).body.code).toBe('bad_params');
    });

    it('deletes only a stopped numbered profile that is not the default', async () => {
        expect((await tool('profile_delete', { profile: 'prod' })).body.code).toBe('not_allowed');
        expect((await tool('profile_delete', { profile: 'prod-2' })).body.code).toBe('profile_running');
        mkdirSync(join(root, '.dou', 'prod-4'));
        writeFileSync(join(root, '.dou', 'prod-4', 'device-id'), 'x');
        expect((await tool('profile_delete', { profile: 'prod-4' })).body).toEqual({
            deleted: 'prod-4',
            dir: join(root, '.dou', 'prod-4'),
        });
        expect(existsSync(join(root, '.dou', 'prod-4'))).toBe(false);
    });

    it('stops a profile through the stop routine and starts it again', async () => {
        hub.dispose();
        const second = join(root, '.dou', 'prod-2');
        hub = createHub({
            roots: rootsFor(root, 'prod'),
            home,
            version: 'test',
            starter: { start: spawnInto },
            send: line => sent.push(JSON.parse(line) as Record<string, unknown>),
            rescanMs: 60_000,
            stop: async dir => {
                if (dir === home) return { ok: false, reason: 'studio', message: 'Studio runs it.' };
                await engines[1]?.close();
                writeFileSync(join(dir, 'stopped'), 'x');
                return { ok: true, service: false, engine: 'shutdown' };
            },
        });
        await call('initialize', {});
        expect((await tool('message_send', { profile: 'prod-2' })).body).toEqual({ from: 'prod-2' });
        expect((await tool('profile_stop', { profile: 'prod-2' })).body).toEqual({
            profile: 'prod-2',
            stopped: true,
            service: false,
            engine: 'shutdown',
        });
        expect((await tool('profile_stop', { profile: 'prod' })).body.code).toBe('not_allowed');
        expect((await tool('profile_start', { profile: 'prod-2' })).body).toEqual({ profile: 'prod-2', running: true });
        expect(existsSync(join(second, 'stopped'))).toBe(false);
        expect((await tool('message_send', { profile: 'prod-2' })).body).toEqual({ from: 'prod-2' });
    });

    it('merges the activity of every connected profile, newest first', async () => {
        const { entries } = (await tool('activity_list')).body;
        expect(entries.map((entry: { profile: string }) => entry.profile)).toEqual(['prod-2', 'prod']);
        const one = (await tool('activity_list', { profile: 'prod' })).body.entries;
        expect(one).toEqual([{ id: 'prod-1', at: 10, tool: 'rooms_list', profile: 'prod' }]);
    });

    it('reconnects to a profile whose engine restarted', async () => {
        await engines[1]?.close();
        await pause(50);
        engines.push(await startEngine(join(root, '.dou', 'prod-2')));
        expect((await tool('message_send', { profile: 'prod-2' })).body).toEqual({ from: 'prod-2' });
    });

    it('starts the engine of a profile whose socket file was left behind by a crash', async () => {
        const stale = join(root, '.dou', 'prod-5');
        mkdirSync(stale);
        writeFileSync(join(stale, 'mcp.sock'), '');
        expect((await tool('message_send', { profile: 'prod-5' })).body).toEqual({ from: 'prod-5' });
    });

    it('gives two profiles created at once their own folders', async () => {
        const [a, b] = await Promise.all([tool('profile_create'), tool('profile_create')]);
        expect([a.body.profile, b.body.profile].sort()).toEqual(['prod-3', 'prod-4']);
    });

    it('refuses to delete the profile chosen as the default', async () => {
        await engines[1]?.close();
        await tool('profile_update', { profile: 'prod-2', default: true });
        expect((await tool('profile_delete', { profile: 'prod-2' })).body.code).toBe('not_allowed');
        expect(existsSync(join(root, '.dou', 'prod-2'))).toBe(true);
    });

    it('lists its own tools when the default engine is late, then says the list changed', async () => {
        hub.dispose();
        await engines[0]?.close();
        sent = [];
        hub = makeHub(
            {
                start: async dir => {
                    await pause(300);
                    return spawnInto(dir);
                },
            },
            100
        );
        await call('initialize', {});
        const { tools } = (await call('tools/list')).result as { tools: { name: string }[] };
        expect(tools.map(entry => entry.name)).toEqual(HUB_TOOLS.map(entry => entry.name));
        await pause(1_000);
        expect(sent.some(message => message.method === 'notifications/tools/list_changed')).toBe(true);
        const again = (await call('tools/list')).result as { tools: { name: string }[] };
        expect(again.tools[0]?.name).toBe('message_send');
    });

    it('says the Studio tools need DoU Studio when it is not running', async () => {
        expect((await tool('split_set', { profiles: ['prod', 'prod-2'] })).body.code).toBe('shell_unavailable');
        expect((await tool('split_set', { profiles: [] })).body.code).toBe('bad_params');
        expect((await tool('profile_show', { profile: 'prod-2' })).body.code).toBe('shell_unavailable');
        expect((await tool('profile_close', { profile: 'prod-2' })).body.code).toBe('shell_unavailable');
    });

    describe('with DoU Studio running', () => {
        let studio: Server;
        let asked: { method: string; params: unknown }[];
        let answers: Record<string, (params: Record<string, unknown>) => unknown>;
        const second = (): string => join(root, '.dou', 'prod-2');

        beforeEach(async () => {
            hub.dispose();
            studio = await listenAsStudio(home);
            asked = [];
            answers = {
                'profiles.list': () => ({
                    profiles: [
                        { dir: home, shown: true, focused: true },
                        { dir: second(), shown: false },
                    ],
                }),
            };
            hub = createHub({
                roots: rootsFor(root, 'prod'),
                home,
                version: 'test',
                starter: { start: spawnInto },
                send: line => sent.push(JSON.parse(line) as Record<string, unknown>),
                rescanMs: 60_000,
                shell: () => async (method, params) => {
                    asked.push({ method, params });
                    const answer = answers[method];
                    if (!answer) throw new AgentToolError('shell_error', `unknown method ${method}`);
                    return answer((params ?? {}) as Record<string, unknown>);
                },
            });
            await call('initialize', {});
        });

        afterEach(async () => {
            await new Promise(done => studio.close(() => done(undefined)));
        });

        it('closes a profile through Studio and drops its engine connection', async () => {
            expect((await tool('message_send', { profile: 'prod-2' })).body).toEqual({ from: 'prod-2' });
            const engine = engines.find(each => each.dir === second());
            const before = engine?.connected() ?? 0;
            answers['profiles.close'] = params => ({ closed: params.dir, panes: [home], focused: home });
            const closed = await tool('profile_close', { profile: 'prod-2' });
            expect(closed.body).toEqual({
                closed: true,
                profile: 'prod-2',
                panes: [home],
                focused: home,
            });
            expect(asked.filter(entry => entry.method === 'profiles.close')).toEqual([
                { method: 'profiles.close', params: { dir: second() } },
            ]);
            for (let tries = 0; tries < 20 && engine?.connected() === before; tries++) await pause(25);
            expect(engine?.connected()).toBe(before - 1);
        });

        it('passes on the refusals for the starting profile and an unhosted one', async () => {
            answers['profiles.close'] = params => {
                if (params.dir === home) {
                    throw new AgentToolError('not_allowed', 'this profile started DoU Studio.');
                }
                throw new AgentToolError('not_hosted', 'DoU Studio does not host this profile.');
            };
            expect((await tool('profile_close', { profile: 'prod' })).body.code).toBe('not_allowed');
            expect((await tool('profile_close', { profile: 'prod-2' })).body.code).toBe('not_hosted');
        });

        it('says an older Studio is outdated when it does not know how to close', async () => {
            const outdated = (await tool('profile_close', { profile: 'prod-2' })).body;
            expect(outdated.code).toBe('studio_outdated');
            expect(outdated.message).toMatch(/profile closing/);
        });

        it('lets profile_show reopen a closed profile and clears its stopped mark', async () => {
            writeFileSync(join(second(), 'stopped'), 'x');
            answers['profiles.show'] = params => ({ panes: [params.dir], focused: params.dir });
            expect((await tool('profile_show', { profile: 'prod-2' })).body).toEqual({
                panes: [second()],
                focused: second(),
            });
            expect(existsSync(join(second(), 'stopped'))).toBe(false);
        });

        it('keeps the stopped mark when Studio refuses to show the profile', async () => {
            writeFileSync(join(second(), 'stopped'), 'x');
            answers['profiles.show'] = () => {
                throw new AgentToolError('shell_error', 'elsewhere runs in another process');
            };
            expect((await tool('profile_show', { profile: 'prod-2' })).body.code).toBe('shell_error');
            expect(existsSync(join(second(), 'stopped'))).toBe(true);
        });
    });
});

describe('hub helpers', () => {
    it('adds the profile argument, and refuses an engine tool that already takes one', () => {
        const spec = { name: 'x', description: '', inputSchema: { type: 'object', properties: { a: {} } } };
        const once = withProfileParam(spec);
        expect(Object.keys((once.inputSchema.properties as object) ?? {})).toEqual(['a', 'profile']);
        expect(() => withProfileParam(once)).toThrow(/already takes profile/);
    });

    it('keeps notifications that carry no text', () => {
        expect(tagNotification({ method: 'm', params: { content: 3 } }, 'prod-2', 'P')).toEqual({
            method: 'm',
            params: { content: 3, meta: { profile: 'prod-2' } },
        });
    });

    it('allows the read tools and asks before a delete, matching the tool annotations', () => {
        expect(HUB_READ_TOOLS).toEqual(
            HUB_TOOLS.filter(entry => entry.annotations?.readOnlyHint).map(entry => entry.name)
        );
        expect(HUB_ASK_TOOLS).toEqual(
            HUB_TOOLS.filter(entry => entry.annotations?.destructiveHint).map(entry => entry.name)
        );
    });
});
