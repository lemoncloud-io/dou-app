import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import type { Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createAgentTools } from '@chatic/agent-tools';
import { fakeBackend, fakeMessage, fakeRoom } from '@chatic/agent-tools/testing';
import { initAppRuntime, resetRuntimeEngine } from '@chatic/runtime/api';
import type { RuntimeEngine } from '@chatic/runtime/engine';

import { harnessTools } from './harnessTools';
import { createMcpHandler } from './server';
import { readSettingsFile } from '../settings/settingsFile';
import { shellLink } from './shellLink';
import { pushEvents, shutdownMethods, statusMethods } from './serveMcp';
import { listenMcp } from './socket';

const listSites = jest.fn();
jest.mock('../sites', () => ({ listSites: () => listSites() }));

const posix = process.platform === 'win32' ? describe.skip : describe;

posix('dou MCP server', () => {
    let profile: string;
    let shell: Server | undefined;
    const shellCalls: Array<{ method: string; params: unknown }> = [];

    const startShell = async (): Promise<void> => {
        shell = createServer(socket => {
            socket.on('data', chunk => {
                const request = JSON.parse(chunk.toString().trim());
                shellCalls.push({ method: request.method, params: request.params });
                if (request.method === 'studio.set' && request.params.key === 'theme.preset') {
                    const error = {
                        code: -32010,
                        message: 'not_allowed: the agent may not change theme',
                        data: { code: 'not_allowed', message: 'the agent may not change theme', area: 'theme' },
                    };
                    socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, error })}\n`);
                    return;
                }
                if (request.method === 'logs_tail' && request.params.file === 'webview') {
                    const error = { code: -32000, message: 'not_allowed: the agent may not read logs' };
                    socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, error })}\n`);
                    return;
                }
                if (request.method === 'studio.events') {
                    setTimeout(() => {
                        const result = { cursor: 3, events: [], dropped: 0, reset: false };
                        socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, result })}\n`);
                    }, request.params.timeoutMs);
                    return;
                }
                const result =
                    request.method === 'screenshot' ? { format: 'png', base64: 'iVBORw==' } : { ok: request.method };
                socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: request.id, result })}\n`);
            });
        });
        await new Promise<void>(resolve => shell?.listen(join(profile, 'shell.sock'), resolve));
    };

    const build = (backend = fakeBackend({ rooms: [fakeRoom()] })) => {
        const getSettings = readSettingsFile(profile, () => ({ cloudId: null, siteId: null }));
        const agent = createAgentTools({ backend, getSettings });
        const handler = createMcpHandler({
            tools: [...agent.tools, ...harnessTools(shellLink(profile, 2000), getSettings)],
            name: 'dou',
            version: '0.0.1',
            methods: { 'dou/ping': async () => ({ pong: true }) },
        });
        return { backend, agent, handler };
    };

    const rpc = async (handler: ReturnType<typeof build>['handler'], method: string, params?: unknown) =>
        JSON.parse((await handler(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }))) ?? 'null');

    beforeEach(() => {
        profile = mkdtempSync(join(tmpdir(), 'dou-mcp-'));
        shellCalls.length = 0;
    });
    afterEach(async () => {
        await new Promise<void>(resolve => (shell ? shell.close(() => resolve()) : resolve()));
        shell = undefined;
        rmSync(profile, { recursive: true, force: true });
    });

    it('answers initialize and lists the registry tools plus the harness tools', async () => {
        const { handler, agent } = build();
        const init = await rpc(handler, 'initialize', { protocolVersion: '2025-03-26' });
        expect(init.result).toMatchObject({ protocolVersion: '2025-03-26', serverInfo: { name: 'dou' } });
        expect(await handler(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }))).toBeUndefined();
        const list = await rpc(handler, 'tools/list');
        const names = list.result.tools.map((tool: { name: string }) => tool.name);
        for (const tool of agent.tools) expect(names).toContain(tool.name);
        expect(names).toEqual(
            expect.arrayContaining([
                'app_reload',
                'app_source',
                'screenshot',
                'logs_tail',
                'mini_app_open',
                'mini_app_list',
                'mini_app_close',
                'window_set',
                'studio_get',
                'studio_set',
                'studio_events',
                'studio_push',
                'page_query',
                'page_expect',
                'page_navigate',
                'page_scroll',
                'page_click',
                'page_type',
                'page_key',
                'page_eval',
            ])
        );
        expect(names).toHaveLength(agent.tools.length + 20);
        expect((await rpc(handler, 'dou/ping')).result).toEqual({ pong: true });
        expect((await rpc(handler, 'nope')).error.code).toBe(-32601);
    });

    it('re-reads settings.json on every call: tier read refuses send, a later write tier allows it', async () => {
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'read' }));
        const { handler, backend } = build();
        const send = () =>
            rpc(handler, 'tools/call', { name: 'message_send', arguments: { channelId: 'r1', text: 'hi' } });
        const refused = await send();
        expect(refused.result.isError).toBe(true);
        expect(JSON.parse(refused.result.content[0].text).code).toBe('tier_read_only');
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'write', allowRooms: ['r1'] }));
        const sent = await send();
        expect(sent.result.isError).toBeUndefined();
        expect((backend as ReturnType<typeof fakeBackend>).sent).toHaveLength(1);
    });

    it('opens a profile without settings.json and treats a broken or unreadable one as tier off', async () => {
        const { handler } = build();
        const list = () => rpc(handler, 'tools/call', { name: 'rooms_list', arguments: {} });
        const open = JSON.parse((await list()).result.content[0].text);
        expect(open.list[0]).toMatchObject({ readable: true, writable: true });
        writeFileSync(join(profile, 'settings.json'), '{ nope');
        expect(JSON.parse((await list()).result.content[0].text).code).toBe('tier_off');
        rmSync(join(profile, 'settings.json'));
        mkdirSync(join(profile, 'settings.json'));
        expect(JSON.parse((await list()).result.content[0].text).code).toBe('tier_off');
    });

    it('forwards harness tools to shell.sock and returns the screenshot as image content', async () => {
        await startShell();
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'write' }));
        const { handler } = build();
        const shot = await rpc(handler, 'tools/call', { name: 'screenshot', arguments: {} });
        expect(shot.result.content).toEqual([{ type: 'image', data: 'iVBORw==', mimeType: 'image/png' }]);
        await rpc(handler, 'tools/call', { name: 'logs_tail', arguments: { file: 'node', lines: 5 } });
        await rpc(handler, 'tools/call', { name: 'mini_app_open', arguments: { source: './dist' } });
        expect(shellCalls.map(call => call.method)).toEqual(['screenshot', 'logs_tail', 'mini_app_open']);
        expect(shellCalls[0].params).toEqual({ scope: 'window' });
        expect(shellCalls[1].params).toEqual({ file: 'node', lines: 5 });
        expect(shellCalls[2].params).toEqual({ source: './dist' });
        const bad = await rpc(handler, 'tools/call', { name: 'logs_tail', arguments: { file: '../etc' } });
        expect(JSON.parse(bad.result.content[0].text).code).toBe('bad_params');
        await rpc(handler, 'tools/call', { name: 'screenshot', arguments: { scope: 'page' } });
        expect(shellCalls[3]).toMatchObject({ method: 'screenshot', params: { scope: 'page' } });
        const wrongScope = await rpc(handler, 'tools/call', { name: 'screenshot', arguments: { scope: 'studio' } });
        expect(JSON.parse(wrongScope.result.content[0].text).code).toBe('bad_params');
    });

    it('keeps DoU tools working and returns a tool error when the shell is absent', async () => {
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'write' }));
        const { handler } = build();
        const shot = await rpc(handler, 'tools/call', { name: 'screenshot', arguments: {} });
        expect(shot.result.isError).toBe(true);
        expect(JSON.parse(shot.result.content[0].text).code).toBe('shell_unavailable');
        expect(
            (await rpc(handler, 'tools/call', { name: 'rooms_list', arguments: {} })).result.isError
        ).toBeUndefined();
    });

    it('forwards studio tools to shell.sock and reads a not_allowed refusal with its area', async () => {
        await startShell();
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'write' }));
        const { handler } = build();
        const callTool = (name: string, args: unknown) => rpc(handler, 'tools/call', { name, arguments: args });
        await callTool('studio_get', {});
        await callTool('studio_set', { key: 'net.offline', value: true });
        await callTool('studio_push', { title: 'Alex', body: 'hi', roomId: 'r1', extra: 'x' });
        expect(shellCalls.map(call => [call.method, call.params])).toEqual([
            ['studio.get', {}],
            ['studio.set', { key: 'net.offline', value: true }],
            ['studio.push', { title: 'Alex', body: 'hi', roomId: 'r1' }],
        ]);
        const refused = await callTool('studio_set', { key: 'theme.preset', value: 'dark' });
        expect(refused.result.isError).toBe(true);
        const body = JSON.parse(refused.result.content[0].text);
        expect(body.code).toBe('not_allowed');
        expect(body.message).toContain('the agent may not change theme (area: theme).');
        expect(body.message).toContain('Studio permission table');
        const logs = await callTool('logs_tail', { file: 'webview' });
        expect(JSON.parse(logs.result.content[0].text)).toMatchObject({
            code: 'not_allowed',
            message: expect.stringContaining('the agent may not read logs.'),
        });
    });

    it('waits for studio_events past the shell call timeout, bounded by its own maximum', async () => {
        await startShell();
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'read' }));
        const { handler } = build();
        const waited = await rpc(handler, 'tools/call', {
            name: 'studio_events',
            arguments: { cursor: 2, timeoutMs: 2500 },
        });
        expect(waited.result.isError).toBeUndefined();
        expect(JSON.parse(waited.result.content[0].text)).toMatchObject({ cursor: 3, events: [] });
        expect(shellCalls[0].params).toEqual({ cursor: 2, timeoutMs: 2500 });
    }, 10_000);

    it('answers shell_unavailable from studio tools when no shell is attached', async () => {
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'write' }));
        const { handler } = build();
        for (const name of ['studio_get', 'studio_events']) {
            const answer = await rpc(handler, 'tools/call', { name, arguments: {} });
            expect(JSON.parse(answer.result.content[0].text).code).toBe('shell_unavailable');
        }
    });

    it('gates harness tools by tier: read blocks mutating ones, off blocks all', async () => {
        await startShell();
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'read' }));
        const { handler } = build();
        const reload = await rpc(handler, 'tools/call', { name: 'app_reload', arguments: {} });
        expect(JSON.parse(reload.result.content[0].text).code).toBe('tier_read_only');
        const tail = await rpc(handler, 'tools/call', { name: 'logs_tail', arguments: {} });
        expect(tail.result.isError).toBeUndefined();
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ tier: 'off' }));
        const off = await rpc(handler, 'tools/call', { name: 'logs_tail', arguments: {} });
        expect(JSON.parse(off.result.content[0].text).code).toBe('tier_off');
    });

    it('serves lines over mcp.sock with mode 0600, refuses a live socket, replaces a stale one, and removes it on close', async () => {
        const { handler } = build();
        const listener = await listenMcp(profile, handler);
        const file = join(profile, 'mcp.sock');
        expect(statSync(file).mode & 0o777).toBe(0o600);
        const answer = await new Promise<string>(resolve => {
            const client = createConnection(file);
            client.on('data', chunk => {
                client.destroy();
                resolve(chunk.toString());
            });
            client.write(`${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' })}\n`);
        });
        expect(JSON.parse(answer)).toEqual({ jsonrpc: '2.0', id: 3, result: {} });
        await expect(listenMcp(profile, handler)).rejects.toThrow(/already serves/);
        await listener.close();
        expect(() => statSync(file)).toThrow();
        writeFileSync(file, '');
        const again = await listenMcp(profile, handler);
        await again.close();
    });

    it('pushes a mention to an initialized client as a Claude channel notification, and not plain room chatter', async () => {
        const backend = fakeBackend({ rooms: [fakeRoom()] });
        const { agent } = build(backend);
        const handler = createMcpHandler({ tools: agent.tools, name: 'dou', version: '0.0.1', channel: true });
        const listener = await listenMcp(profile, handler, pushEvents(agent));
        const client = createConnection(join(profile, 'mcp.sock'));
        const lines: Array<Record<string, unknown>> = [];
        client.setEncoding('utf8');
        let buffer = '';
        client.on('data', (chunk: string) => {
            buffer += chunk;
            const parts = buffer.split('\n');
            buffer = parts.pop() ?? '';
            parts.filter(Boolean).forEach(part => lines.push(JSON.parse(part)));
        });
        const until = async (test: () => boolean): Promise<void> => {
            for (let tries = 0; tries < 100 && !test(); tries += 1) await new Promise(r => setTimeout(r, 10));
        };
        client.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
        await until(() => lines.length === 1);
        expect(lines[0]).toMatchObject({ result: { capabilities: { experimental: { 'claude/channel': {} } } } });
        backend.emit({ message: fakeMessage({ id: 'r1:2', chatNo: 2 }), isDirect: false, repliesToMe: false });
        client.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
        await new Promise(r => setTimeout(r, 20));
        backend.emit({ message: fakeMessage({ id: 'r1:3', chatNo: 3 }), isDirect: false, repliesToMe: false });
        backend.emit({
            message: fakeMessage({ id: 'r1:4', chatNo: 4, content: 'ping', mention: { userIds: ['u1'], all: false } }),
            isDirect: false,
            repliesToMe: false,
        });
        await until(() => lines.length === 2);
        client.destroy();
        await listener.close();
        expect(lines).toHaveLength(2);
        expect(lines[1]).toMatchObject({
            method: 'notifications/claude/channel',
            params: { meta: { kind: 'mention', room_id: 'r1', message_id: 'r1:4', sender_id: 'u2' } },
        });
        expect((lines[1].params as { content: string }).content).toContain('<untrusted-message-content>\nping');
    });

    it('pushes plain messages of a pushRooms room as channel notifications, and none at tier off', async () => {
        writeFileSync(
            join(profile, 'settings.json'),
            JSON.stringify({ tier: 'read', allowRooms: ['r1'], pushRooms: ['r1'] })
        );
        const backend = fakeBackend({ rooms: [fakeRoom()] });
        const { agent } = build(backend);
        const getSettings = readSettingsFile(profile, () => ({ cloudId: null, siteId: null }));
        const lines: string[] = [];
        const stop = pushEvents(agent, getSettings)(line => lines.push(line));
        backend.emit({ message: fakeMessage({ id: 'r1:5', chatNo: 5 }), isDirect: false, repliesToMe: false });
        writeFileSync(
            join(profile, 'settings.json'),
            JSON.stringify({ tier: 'off', allowRooms: ['r1'], pushRooms: ['r1'] })
        );
        backend.emit({ message: fakeMessage({ id: 'r1:6', chatNo: 6 }), isDirect: false, repliesToMe: false });
        stop();
        expect(lines.map(line => JSON.parse(line).params.meta)).toEqual([
            expect.objectContaining({ kind: 'room', room_id: 'r1', message_id: 'r1:5' }),
        ]);
    });

    it('marks read tools read-only and posting tools as open-world writes', async () => {
        const { handler } = build();
        const list = await rpc(handler, 'tools/list');
        const byName = new Map(
            list.result.tools.map((tool: { name: string; annotations?: unknown }) => [tool.name, tool.annotations])
        );
        expect(byName.get('rooms_list')).toMatchObject({ readOnlyHint: true });
        expect(byName.get('events_wait')).toMatchObject({ readOnlyHint: true });
        expect(byName.get('message_send')).toMatchObject({ readOnlyHint: false, openWorldHint: true });
        expect(byName.get('screenshot')).toMatchObject({ readOnlyHint: true });
        expect(byName.get('studio_get')).toMatchObject({ readOnlyHint: true });
        expect(byName.get('studio_events')).toMatchObject({ readOnlyHint: true });
        expect(byName.get('studio_set')).toMatchObject({ readOnlyHint: false, openWorldHint: false });
        expect(byName.get('studio_push')).toMatchObject({ readOnlyHint: false, openWorldHint: false });
    });
});

describe('dou status methods', () => {
    afterEach(() => resetRuntimeEngine());

    it('dou/status reports the selected and committed place, and dou/sites lists the places', async () => {
        initAppRuntime({
            session: {
                snapshot: () => ({
                    auth: { isAuthenticated: true },
                    committedSiteId: 's1',
                    context: {
                        activeServer: { kind: 'cloud', cloudId: 'c1', siteId: 's2' },
                        identity: { userId: 'u1' },
                    },
                }),
            },
        } as unknown as RuntimeEngine);
        const methods = statusMethods(undefined, () => 'Mina의 MacBook · DoU Agent');
        await expect(methods['dou/status'](undefined)).resolves.toEqual({
            signedIn: true,
            guest: false,
            userId: 'u1',
            userName: null,
            email: null,
            agentDeviceName: 'Mina의 MacBook · DoU Agent',
            cloudName: null,
            activeServer: { kind: 'cloud', cloudId: 'c1', siteId: 's2', committedSiteId: 's1' },
            capabilities: { shell: false },
        });
        const list = { cloudId: 'c1', active: 's2', selected: 's2', sites: [{ siteId: 's2', name: 'Dev' }] };
        listSites.mockResolvedValueOnce(list);
        await expect(methods['dou/sites'](undefined)).resolves.toEqual(list);
    });

    it('dou/status names the signed-in person and the cloud when the session knows them', async () => {
        initAppRuntime({
            session: {
                snapshot: () => ({
                    auth: { isAuthenticated: true },
                    committedSiteId: 's1',
                    context: {
                        activeServer: { kind: 'cloud', cloudId: 'c1', siteId: 's1' },
                        identity: { userId: 'u1' },
                    },
                    activeUser: { id: 'u1', name: ' Raine ' },
                    pairing: { cloudIds: ['c1'], cloudNames: { c1: 'Lemon' } },
                }),
            },
        } as unknown as RuntimeEngine);
        await expect(statusMethods()['dou/status'](undefined)).resolves.toMatchObject({
            userName: 'Raine',
            cloudName: 'Lemon',
        });
    });

    it('dou/status gives no name for the device guest, whose name is its device id', async () => {
        initAppRuntime({
            session: {
                snapshot: () => ({
                    auth: { isAuthenticated: true },
                    committedSiteId: null,
                    context: { activeServer: { kind: 'relay' }, identity: { userId: 'g1' } },
                    activeUser: { id: 'g1', name: 'device-id', userRole: 'guest' },
                    pairing: { cloudIds: ['c1'], cloudNames: { c1: 'Lemon' } },
                }),
            },
        } as unknown as RuntimeEngine);
        await expect(statusMethods(undefined, () => 'x')['dou/status'](undefined)).resolves.toMatchObject({
            guest: true,
            email: null,
            userName: null,
            cloudName: null,
        });
    });
});

describe('dou/shutdown', () => {
    it('answers first, then ends the engine', async () => {
        const shutdown = jest.fn();
        const answer = await shutdownMethods(shutdown)['dou/shutdown']?.({});
        expect(answer).toEqual({ stopping: true, pid: process.pid });
        expect(shutdown).not.toHaveBeenCalled();
        await new Promise(resolve => setImmediate(resolve));
        expect(shutdown).toHaveBeenCalledTimes(1);
    });
});
