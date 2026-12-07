import { AgentToolError, defaultSettings } from '@chatic/agent-tools';
import type { Settings, ToolDef } from '@chatic/agent-tools';

import { HARNESS_READ_TOOLS, HARNESS_WRITE_TOOLS, harnessTools } from './harnessTools';

const settings = (tier: Settings['tier']): Settings => ({ ...defaultSettings(), tier });

const setup = (tier: Settings['tier'] = 'write') => {
    const calls: Array<{ method: string; params: unknown; waitMs: unknown }> = [];
    const call = jest.fn(async (method: string, params?: unknown, waitMs?: number) => {
        calls.push({ method, params, waitMs });
        return { ok: method };
    });
    const tools = new Map<string, ToolDef>(harnessTools(call, () => settings(tier)).map(tool => [tool.name, tool]));
    const run = (name: string, params: unknown = {}) => {
        const tool = tools.get(name);
        if (!tool) throw new Error(`no tool ${name}`);
        return tool.handler(params);
    };
    return { calls, run, tools };
};

const codeOf = async (promise: Promise<unknown>): Promise<string> => {
    try {
        await promise;
    } catch (error) {
        if (error instanceof AgentToolError) return error.code;
        throw error;
    }
    throw new Error('expected a tool error');
};

describe('studio harness tools', () => {
    it('names every harness tool once, as read or write', () => {
        const { tools } = setup();
        expect([...HARNESS_READ_TOOLS, ...HARNESS_WRITE_TOOLS].sort()).toEqual([...tools.keys()].sort());
        expect(HARNESS_READ_TOOLS).toEqual(expect.arrayContaining(['studio_get', 'studio_events']));
        expect(HARNESS_WRITE_TOOLS).toEqual(expect.arrayContaining(['studio_set', 'studio_push']));
    });

    it('forwards studio_get and studio_set with only key and value, null included', async () => {
        const { calls, run } = setup();
        await run('studio_get', { ignored: true });
        await run('studio_set', { key: 'app.ui.theme', value: null, extra: 1 });
        await run('studio_set', { key: 'screen.device', value: { width: 500, height: 900 } });
        expect(calls.map(({ method, params }) => [method, params])).toEqual([
            ['studio.get', { ignored: true }],
            ['studio.set', { key: 'app.ui.theme', value: null }],
            ['studio.set', { key: 'screen.device', value: { width: 500, height: 900 } }],
        ]);
    });

    it('refuses a studio_set without a key or a value', async () => {
        const { calls, run } = setup();
        expect(await codeOf(run('studio_set', { value: true }))).toBe('bad_params');
        expect(await codeOf(run('studio_set', { key: 'net.offline' }))).toBe('bad_params');
        expect(calls).toHaveLength(0);
    });

    it('lets a perms key only narrow the table and never sends a widening call', async () => {
        const { calls, run } = setup();
        expect(await codeOf(run('studio_set', { key: 'perms.theme', value: true }))).toBe('not_allowed');
        expect(await codeOf(run('studio_set', { key: 'perms.net', value: 'false' }))).toBe('not_allowed');
        await run('studio_set', { key: 'perms.net', value: false });
        expect(calls.map(({ params }) => params)).toEqual([{ key: 'perms.net', value: false }]);
        expect(
            await codeOf(
                run('studio_set', {
                    key: 'batch',
                    value: [
                        { key: 'screen.zoom', value: 90 },
                        { key: 'perms.env', value: true },
                    ],
                })
            )
        ).toBe('not_allowed');
        expect(calls).toHaveLength(1);
    });

    it('bounds studio_events: cursor at least 0, timeoutMs 0 to 25000, default 0, and extends the call by the wait', async () => {
        const { calls, run } = setup();
        await run('studio_events');
        await run('studio_events', { cursor: -4, timeoutMs: 999_999 });
        await run('studio_events', { cursor: 7, timeoutMs: -1 });
        expect(calls).toEqual([
            { method: 'studio.events', params: { cursor: 0, timeoutMs: 0 }, waitMs: 0 },
            { method: 'studio.events', params: { cursor: 0, timeoutMs: 25_000 }, waitMs: 25_000 },
            { method: 'studio.events', params: { cursor: 7, timeoutMs: 0 }, waitMs: 0 },
        ]);
        expect(await codeOf(run('studio_events', { cursor: 'x' }))).toBe('bad_params');
        expect(await codeOf(run('studio_events', { timeoutMs: 1.5 }))).toBe('bad_params');
    });

    it('sends studio_push with a title and only the known string fields', async () => {
        const { calls, run } = setup();
        await run('studio_push', { title: 'Alex', body: 'hi', roomId: 'r1', cid: 'c1', sid: 's1', deeplink: 'x' });
        expect(calls[0]).toMatchObject({
            method: 'studio.push',
            params: { title: 'Alex', body: 'hi', roomId: 'r1', cid: 'c1', sid: 's1' },
        });
        expect(await codeOf(run('studio_push', { body: 'hi' }))).toBe('bad_params');
        expect(await codeOf(run('studio_push', { title: ' ' }))).toBe('bad_params');
        expect(await codeOf(run('studio_push', { title: 'A', roomId: 3 }))).toBe('bad_params');
        expect(calls).toHaveLength(1);
    });

    it('follows the tier: read allows studio_get and studio_events, refuses set and push; off refuses all', async () => {
        const read = setup('read');
        await read.run('studio_get');
        await read.run('studio_events');
        expect(await codeOf(read.run('studio_set', { key: 'net.offline', value: true }))).toBe('tier_read_only');
        expect(await codeOf(read.run('studio_push', { title: 'A' }))).toBe('tier_read_only');
        expect(read.calls.map(({ method }) => method)).toEqual(['studio.get', 'studio.events']);
        const off = setup('off');
        for (const name of ['studio_get', 'studio_events']) expect(await codeOf(off.run(name))).toBe('tier_off');
        expect(off.calls).toHaveLength(0);
    });
});
