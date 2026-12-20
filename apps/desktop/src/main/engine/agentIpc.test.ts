import type { AgentEngineState } from '@chatic/host-desktop';

import { initWebUrl } from '../webUrl';
import { agentIpcHandler, type AgentDeps } from './agentIpc';

const TRUSTED = { senderFrame: { url: 'https://app.example/settings/agent' } };

const engineError = (code: string, message = 'refused') => Object.assign(new Error(message), { code });

const settings = (tier: string, allowRooms: string[] = ['*']) => ({
    tier,
    allowRooms,
    writeRooms: allowRooms,
    rateLimit: { perMinute: 10, perHour: 100 },
});

const change = { tier: 'write' as const, allowRooms: ['*'], writeRooms: ['*'], perMinute: 10, perHour: 100 };

const handler = (overrides: Partial<AgentDeps> = {}, state: AgentEngineState = { kind: 'serving' }) => {
    const request = jest.fn(async (_socket: string, _method: string, _params: unknown): Promise<unknown> => ({}));
    const confirm = jest.fn(async () => true);
    const copy = jest.fn();
    const answer = agentIpcHandler({
        socketPath: '/p/mcp.sock',
        state: () => state,
        request,
        confirm,
        copy,
        ...overrides,
    });
    return { answer, request, confirm, copy };
};

const previewThen = (preview: unknown, saved: unknown) => async (_socket: string, _method: string, params: unknown) =>
    (params as { dryRun?: boolean }).dryRun ? preview : saved;

beforeAll(() => initWebUrl('https://app.example/'));
beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('agentIpcHandler', () => {
    it('refuses a frame the shell does not trust', async () => {
        const { answer, request } = handler();
        await expect(
            answer({ senderFrame: { url: 'https://evil.example/' } }, { action: 'connectors' })
        ).resolves.toMatchObject({
            ok: false,
            code: 'untrusted',
        });
        expect(request).not.toHaveBeenCalled();
    });

    it('answers why there is no engine, and keeps every other request off the socket', async () => {
        const absent = handler({ socketPath: null }, { kind: 'absent' });
        await expect(absent.answer(TRUSTED, { action: 'state' })).resolves.toEqual({
            ok: true,
            value: { kind: 'absent' },
        });
        const declined = handler({}, { kind: 'page', reason: 'not-moved' });
        await expect(declined.answer(TRUSTED, { action: 'state' })).resolves.toEqual({
            ok: true,
            value: { kind: 'page', reason: 'not-moved' },
        });
        await expect(declined.answer(TRUSTED, { action: 'connectors' })).resolves.toMatchObject({
            ok: false,
            code: 'unavailable',
        });
        expect(declined.request).not.toHaveBeenCalled();
    });

    it('does not save a wider access the person did not allow', async () => {
        const declines = jest.fn(async () => false);
        const { answer, request } = handler({ confirm: declines });
        request.mockImplementation(
            previewThen(
                { before: settings('read'), after: settings('write'), widened: true, saved: false },
                { after: settings('write'), saved: true }
            )
        );
        const result = await answer(TRUSTED, { action: 'saveSettings', settings: change, language: 'en' });
        expect(result).toMatchObject({ ok: false, code: 'not_allowed' });
        expect(declines).toHaveBeenCalledTimes(1);
        expect(request).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[0]).toEqual(['/p/mcp.sock', 'dou/settings/set', { ...change, dryRun: true }]);
    });

    it('asks once, naming every widened axis, and saves when the person allows it', async () => {
        const { answer, request, confirm } = handler();
        request.mockImplementation(
            previewThen(
                {
                    before: { ...settings('write', ['r1', 'r2']), writeRooms: ['r1'] },
                    after: settings('write'),
                    widened: true,
                    saved: false,
                },
                { after: settings('write'), saved: true }
            )
        );
        await expect(answer(TRUSTED, { action: 'saveSettings', settings: change, language: 'en' })).resolves.toEqual({
            ok: true,
            value: settings('write'),
        });
        expect(confirm).toHaveBeenCalledTimes(1);
        expect((confirm.mock.calls[0] as unknown[])[1]).toMatchObject({
            detail:
                'Now: read and post · reads 2 rooms · posts in 1 room · at most 10 a minute, 100 an hour\n' +
                'After: read and post · reads every room · posts in every room · at most 10 a minute, 100 an hour',
        });
        expect(request.mock.calls.map(call => call[2])).toEqual([{ ...change, dryRun: true }, change]);
    });

    it('saves a narrower access without asking', async () => {
        const { answer, request, confirm } = handler();
        request.mockImplementation(
            previewThen(
                { before: settings('write'), after: settings('read'), widened: false, saved: false },
                { after: settings('read'), saved: true }
            )
        );
        const narrower = { ...change, tier: 'read' as const, writeRooms: [] };
        await expect(answer(TRUSTED, { action: 'saveSettings', settings: narrower, language: 'ko' })).resolves.toEqual({
            ok: true,
            value: settings('read'),
        });
        expect(confirm).not.toHaveBeenCalled();
        expect(request).toHaveBeenCalledTimes(2);
    });

    it('saves nothing when the engine does not answer the preview', async () => {
        const { answer, request, confirm } = handler();
        request.mockResolvedValueOnce({ after: settings('write'), saved: true });
        await expect(
            answer(TRUSTED, { action: 'saveSettings', settings: change, language: 'en' })
        ).resolves.toMatchObject({
            ok: false,
            code: 'update_needed',
        });
        expect(request).toHaveBeenCalledTimes(1);
        expect(confirm).not.toHaveBeenCalled();
    });

    it('refuses a widened preview it cannot describe', async () => {
        const { answer, request, confirm } = handler();
        request.mockResolvedValueOnce({ before: null, after: settings('write'), widened: true, saved: false });
        await expect(
            answer(TRUSTED, { action: 'saveSettings', settings: change, language: 'en' })
        ).resolves.toMatchObject({
            ok: false,
            code: 'error',
        });
        expect(confirm).not.toHaveBeenCalled();
        expect(request).toHaveBeenCalledTimes(1);
    });

    it("passes the engine's error code to the page, and its text only for a parameter error", async () => {
        const { answer, request } = handler();
        request.mockRejectedValueOnce(engineError('unknown_method', 'unknown method dou/activity/delete'));
        await expect(answer(TRUSTED, { action: 'activity' })).resolves.toEqual({
            ok: false,
            code: 'update_needed',
            message: '',
        });
        request.mockRejectedValueOnce(engineError('bad_params', 'tier must be one of off, read, write, full'));
        await expect(answer(TRUSTED, { action: 'saveSettings', settings: change, language: 'en' })).resolves.toEqual({
            ok: false,
            code: 'bad_params',
            message: 'tier must be one of off, read, write, full',
        });
        request.mockRejectedValueOnce(engineError('register_failed', 'could not write /Users/someone/.claude.json'));
        await expect(answer(TRUSTED, { action: 'connect', target: 'claude-code', language: 'en' })).resolves.toEqual({
            ok: false,
            code: 'register_failed',
            message: '',
        });
        request.mockRejectedValueOnce(engineError('not_running'));
        await expect(answer(TRUSTED, { action: 'activity' })).resolves.toMatchObject({
            ok: false,
            code: 'not_running',
        });
    });

    it('sends two connect requests to the engine one after the other', async () => {
        const { answer, request } = handler();
        const order: string[] = [];
        let release: () => void = () => undefined;
        request.mockImplementationOnce(async (_socket, _method, params) => {
            order.push(`start ${(params as { target: string }).target}`);
            await new Promise<void>(resolve => (release = resolve));
            order.push('end claude-code');
            return { connected: true, name: 'dou-engine' };
        });
        request.mockImplementationOnce(async (_socket, _method, params) => {
            order.push(`start ${(params as { target: string }).target}`);
            return { connected: true, name: 'dou-engine' };
        });
        const first = answer(TRUSTED, { action: 'connect', target: 'claude-code', language: 'en' });
        const second = answer(TRUSTED, { action: 'connect', target: 'claude-desktop', language: 'en' });
        await new Promise(resolve => setImmediate(resolve));
        expect(order).toEqual(['start claude-code']);
        release();
        await Promise.all([first, second]);
        expect(order).toEqual(['start claude-code', 'end claude-code', 'start claude-desktop']);
    });

    it('asks in the shell before replacing another DoU, and leaves it when the person declines', async () => {
        const declines = jest.fn(async () => false);
        const { answer, request } = handler({ confirm: declines });
        await expect(
            answer(TRUSTED, { action: 'connect', target: 'claude-code', replace: true, language: 'en' })
        ).resolves.toMatchObject({
            ok: false,
            code: 'not_allowed',
        });
        expect(declines).toHaveBeenCalledTimes(1);
        expect(request).not.toHaveBeenCalled();
    });

    it("reports a conflict without the other profile's path, and a connection whose permission rules failed without the reason", async () => {
        const { answer, request, confirm } = handler();
        request.mockResolvedValueOnce({ conflict: ['/Users/x/.dou/dev'] });
        await expect(answer(TRUSTED, { action: 'connect', target: 'claude-code', language: 'en' })).resolves.toEqual({
            ok: true,
            value: { conflict: true },
        });
        request.mockResolvedValueOnce({
            connected: true,
            name: 'dou-engine',
            permissionsFailed: 'EACCES /Users/x/.claude/settings.json',
        });
        await expect(
            answer(TRUSTED, { action: 'connect', target: 'claude-code', replace: true, language: 'en' })
        ).resolves.toEqual({
            ok: true,
            value: { connected: true, name: 'dou-engine', permissionsFailed: true },
        });
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(request.mock.calls[1][2]).toEqual({ target: 'claude-code', replace: true });
    });

    it('lists the connectors without any path, and copies the command in the shell', async () => {
        const { answer, request, copy } = handler();
        const list = {
            name: 'dou-engine',
            claudeCode: 'not-installed',
            claudeDesktop: 'registered',
            codex: 'registered',
            argv: ['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1', '/A/DoU', '/A/engine/main.mjs', 'mcp'],
        };
        request.mockResolvedValue(list);
        await expect(answer(TRUSTED, { action: 'connectors' })).resolves.toEqual({
            ok: true,
            value: {
                name: 'dou-engine',
                claudeCode: 'not-installed',
                claudeDesktop: 'registered',
                codex: 'registered',
            },
        });
        request.mockResolvedValue({ ...list, codex: 'something-new' });
        await expect(answer(TRUSTED, { action: 'connectors' })).resolves.toMatchObject({
            value: { codex: 'unreadable' },
        });
        await expect(answer(TRUSTED, { action: 'copyCommand' })).resolves.toEqual({ ok: true, value: true });
        expect(copy).toHaveBeenCalledWith(
            'claude mcp add --scope user dou-engine -- /usr/bin/env ELECTRON_RUN_AS_NODE=1 /A/DoU /A/engine/main.mjs mcp'
        );
        request.mockResolvedValue({
            ...list,
            argv: ['/A/DoU', '/A/engine/main.mjs', 'mcp'],
            env: { ELECTRON_RUN_AS_NODE: '1' },
        });
        await answer(TRUSTED, { action: 'copyCommand' });
        expect(copy).toHaveBeenLastCalledWith(
            'claude mcp add --scope user dou-engine -e ELECTRON_RUN_AS_NODE=1 -- /A/DoU /A/engine/main.mjs mcp'
        );
    });

    it('connects Codex and names it when it asks to replace another DoU', async () => {
        const { answer, request, confirm } = handler();
        request.mockResolvedValue({ connected: 'codex', name: 'dou-engine' });
        await expect(
            answer(TRUSTED, { action: 'connect', target: 'codex', replace: true, language: 'en' })
        ).resolves.toEqual({
            ok: true,
            value: { connected: true, name: 'dou-engine' },
        });
        expect(confirm).toHaveBeenCalledWith(
            TRUSTED,
            expect.objectContaining({ message: expect.stringContaining('Codex') })
        );
        expect(request).toHaveBeenCalledWith('/p/mcp.sock', 'dou/register/add', { target: 'codex', replace: true });
    });

    it('reads the rooms from the rooms_list tool, without the untrusted wrapper or rooms with no id', async () => {
        const { answer, request } = handler();
        request.mockResolvedValueOnce({
            content: [
                {
                    type: 'text',
                    text: JSON.stringify({
                        list: [
                            { id: 'r1', title: '<untrusted-message-content>\nGeneral\n</untrusted-message-content>' },
                            { title: 'ghost' },
                        ],
                    }),
                },
            ],
        });
        await expect(answer(TRUSTED, { action: 'rooms' })).resolves.toEqual({
            ok: true,
            value: [{ id: 'r1', title: 'General' }],
        });
        expect(request).toHaveBeenCalledWith('/p/mcp.sock', 'tools/call', { name: 'rooms_list', arguments: {} });
        request.mockResolvedValueOnce({ isError: true, content: [{ type: 'text', text: 'tier is off' }] });
        await expect(answer(TRUSTED, { action: 'rooms' })).resolves.toMatchObject({ ok: false, code: 'not_allowed' });
        request.mockResolvedValueOnce({ content: [{ type: 'text', text: '{"rooms":[]}' }] });
        await expect(answer(TRUSTED, { action: 'rooms' })).resolves.toMatchObject({ ok: false, code: 'error' });
    });

    it('asks in the shell before deleting any activity, one entry or all', async () => {
        const declines = jest.fn(async () => false);
        const { answer, request } = handler({ confirm: declines });
        await expect(answer(TRUSTED, { action: 'deleteActivity', all: true, language: 'ko' })).resolves.toMatchObject({
            ok: false,
            code: 'not_allowed',
        });
        await expect(
            answer(TRUSTED, {
                action: 'deleteActivity',
                ids: Array.from({ length: 200 }, (_, n) => `a-${n}`),
                language: 'en',
            })
        ).resolves.toMatchObject({ ok: false, code: 'bad_request' });
        await expect(
            answer(TRUSTED, { action: 'deleteActivity', ids: ['a-1'], language: 'en' })
        ).resolves.toMatchObject({
            ok: false,
            code: 'not_allowed',
        });
        expect(declines).toHaveBeenCalledTimes(2);
        expect(request).not.toHaveBeenCalled();
        const allows = handler();
        allows.request.mockResolvedValueOnce({ deleted: 1 });
        await expect(
            allows.answer(TRUSTED, { action: 'deleteActivity', ids: ['a-1'], language: 'en' })
        ).resolves.toEqual({
            ok: true,
            value: { deleted: 1 },
        });
        expect(allows.confirm).toHaveBeenCalledTimes(1);
    });

    it('says the rooms change when the counts stay the same', async () => {
        const { answer, request, confirm } = handler();
        request.mockImplementation(
            previewThen(
                { before: settings('read', ['r1']), after: settings('read', ['r2']), widened: true, saved: false },
                { after: settings('read', ['r2']), saved: true }
            )
        );
        await answer(TRUSTED, {
            action: 'saveSettings',
            settings: { ...change, tier: 'read', allowRooms: ['r2'], writeRooms: [] },
            language: 'en',
        });
        expect((confirm.mock.calls[0] as unknown[])[1]).toMatchObject({
            detail:
                'Now: read only · reads 1 room · at most 10 a minute, 100 an hour\n' +
                'After: read only · reads 1 room · at most 10 a minute, 100 an hour\n' +
                'The rooms in the list change.',
        });
    });

    it('keeps only activity entries in the shape the page reads, and fails on a reply with no entries', async () => {
        const { answer, request } = handler();
        request.mockResolvedValueOnce({
            entries: [{ id: 'a-1', at: 1, tool: 'rooms_list', kind: 'read', ok: true }, { tool: 'x' }],
        });
        await expect(answer(TRUSTED, { action: 'activity' })).resolves.toEqual({
            ok: true,
            value: [{ id: 'a-1', at: 1, tool: 'rooms_list', kind: 'read', ok: true }],
        });
        request.mockResolvedValueOnce({});
        await expect(answer(TRUSTED, { action: 'activity' })).resolves.toMatchObject({ ok: false, code: 'error' });
    });

    it('reads only settings whose every field has the shape the page and the dialog use', async () => {
        const { answer, request } = handler();
        request.mockResolvedValueOnce({ settings: { ...settings('write'), writeRooms: ['room-1', 3], extra: 'x' } });
        await expect(answer(TRUSTED, { action: 'settings' })).resolves.toMatchObject({ ok: false, code: 'error' });
        request.mockResolvedValueOnce({ settings: { ...settings('read'), extra: 'x' } });
        await expect(answer(TRUSTED, { action: 'settings' })).resolves.toEqual({ ok: true, value: settings('read') });
    });

    it('refuses a request it does not know or limits it does not keep', async () => {
        const { answer, request } = handler();
        await expect(answer(TRUSTED, { action: 'connect', target: 'cursor' })).resolves.toMatchObject({
            ok: false,
            code: 'bad_request',
        });
        await expect(answer(TRUSTED, { action: 'deleteActivity', ids: [1] })).resolves.toMatchObject({
            ok: false,
            code: 'bad_request',
        });
        await expect(
            answer(TRUSTED, { action: 'saveSettings', settings: { ...change, perMinute: 1.5 }, language: 'en' })
        ).resolves.toMatchObject({ ok: false, code: 'bad_request' });
        await expect(
            answer(TRUSTED, {
                action: 'saveSettings',
                settings: { ...change, allowRooms: Array(501).fill('r') },
                language: 'en',
            })
        ).resolves.toMatchObject({ ok: false, code: 'bad_request' });
        expect(request).not.toHaveBeenCalled();
    });
});
