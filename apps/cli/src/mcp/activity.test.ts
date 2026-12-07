import { AgentToolError } from '@chatic/agent-tools';
import type { ToolDef } from '@chatic/agent-tools';

import { activityMethods, createActivityLog, kindOf, recordedTools } from './activity';

const tool = (name: string, annotations: ToolDef['annotations'], handler: ToolDef['handler']): ToolDef => ({
    name,
    description: name,
    inputSchema: {},
    annotations,
    handler,
});

describe('activity', () => {
    const read = tool('messages_read', { readOnlyHint: true }, async () => ({ list: [] }));
    const post = tool('message_send', { readOnlyHint: false, openWorldHint: true }, async () => {
        throw new AgentToolError('not_allowed', 'room is not writable');
    });
    const other = tool('settings_update', undefined, async () => ({}));

    it('sorts tools into reads, posts and other calls', () => {
        expect(kindOf(read)).toBe('read');
        expect(kindOf(post)).toBe('post');
        expect(kindOf(other)).toBe('other');
    });

    it('records each call with its room and result, newest first, without the text', async () => {
        const log = createActivityLog(undefined, 'b');
        let clock = 1;
        const [wrappedRead, wrappedPost] = recordedTools([read, post], log, { now: () => clock++ });
        await expect(wrappedRead.handler({ channelId: 'r1' })).resolves.toEqual({ list: [] });
        await expect(wrappedPost.handler({ channelId: 'r2', text: 'secret' })).rejects.toThrow('room is not writable');
        const { entries } = (await activityMethods(log)['dou/activity']({})) as { entries: unknown[] };
        expect(entries).toEqual([
            { id: 'b-2', at: 2, tool: 'message_send', kind: 'post', room: 'r2', ok: false, error: 'not_allowed' },
            { id: 'b-1', at: 1, tool: 'messages_read', kind: 'read', room: 'r1', ok: true },
        ]);
        expect(JSON.stringify(entries)).not.toContain('secret');
    });

    it('marks shell tools as screen activity', async () => {
        const log = createActivityLog();
        const [shot] = recordedTools([tool('screenshot', undefined, async () => ({}))], log, { kind: 'screen' });
        await shot.handler({});
        expect(log.list()[0]).toMatchObject({ tool: 'screenshot', kind: 'screen', ok: true });
    });

    it('keeps only the newest entries and honours a limit', async () => {
        const log = createActivityLog(3);
        for (let at = 1; at <= 5; at++) log.record({ at, tool: 't', kind: 'other', ok: true });
        expect(log.list().map(entry => entry.at)).toEqual([5, 4, 3]);
        const { entries } = (await activityMethods(log)['dou/activity']({ limit: 1 })) as { entries: { at: number }[] };
        expect(entries.map(entry => entry.at)).toEqual([5]);
    });

    it('deletes one entry by id, then all, and says how many went', async () => {
        const log = createActivityLog(undefined, 'b');
        for (let at = 1; at <= 3; at++) log.record({ at, tool: 't', kind: 'other', ok: true });
        const methods = activityMethods(log);
        const [newest] = log.list();
        await expect(methods['dou/activity/delete']({ ids: [newest.id, 'gone'] })).resolves.toEqual({ deleted: 1 });
        expect(log.list().map(entry => entry.at)).toEqual([2, 1]);
        log.record({ at: 4, tool: 't', kind: 'other', ok: true });
        expect(log.list()[0].id).toBe('b-4');
        expect(createActivityLog().list()).toEqual([]);
        await expect(methods['dou/activity/delete']({ all: true })).resolves.toEqual({ deleted: 3 });
        expect(log.list()).toEqual([]);
        await expect(methods['dou/activity/delete']({})).rejects.toMatchObject({ code: 'bad_params' });
        await expect(methods['dou/activity/delete']({ ids: [] })).rejects.toMatchObject({ code: 'bad_params' });
    });
});
