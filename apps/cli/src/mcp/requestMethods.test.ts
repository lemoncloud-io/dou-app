import { AgentToolError, DEFAULT_RATE_LIMIT, createAgentTools } from '@chatic/agent-tools';
import type { Settings } from '@chatic/agent-tools';
import { fakeBackend, fakeMessage, fakeRoom } from '@chatic/agent-tools/testing';

import { createActivityLog } from './activity';
import { plainText, refusalOf, requestMethods, sendRequest, unreadItems } from './requestMethods';
import type { Posted } from './requestMethods';
import { createMcpHandler } from './server';

const settings = (overrides: Partial<Settings> = {}): Settings => ({
    tier: 'write',
    allowRooms: ['r1', 'dm1'],
    writeRooms: ['r1'],
    rateLimit: { ...DEFAULT_RATE_LIMIT },
    ...overrides,
});

const rooms = [
    fakeRoom({ id: 'r1', title: 'General', unread: 3 }),
    fakeRoom({ id: 'dm1', title: 'Mina', stereo: 'dm', unread: 1 }),
    fakeRoom({ id: 'secret', title: 'Secret', unread: 2 }),
];

const messages = [
    fakeMessage({ id: 'r1:1', channelId: 'r1', chatNo: 1, content: 'just chatting', createdAt: 100 }),
    fakeMessage({
        id: 'r1:2',
        channelId: 'r1',
        chatNo: 2,
        content: '@me look',
        mention: { userIds: ['u1'], all: false },
        createdAt: 200,
    }),
    fakeMessage({ id: 'r1:3', channelId: 'r1', chatNo: 3, content: 'reply', parentId: 'r1:0', createdAt: 300 }),
    fakeMessage({ id: 'dm1:1', channelId: 'dm1', ownerName: 'Mina', content: 'hi', createdAt: 400 }),
    fakeMessage({
        id: 'secret:1',
        channelId: 'secret',
        content: 'hidden',
        mention: { userIds: ['u1'], all: false },
        createdAt: 500,
    }),
    fakeMessage({
        id: 'secret:2',
        channelId: 'secret',
        chatNo: 2,
        content: 'hidden dm-like',
        parentId: 'secret:1',
        createdAt: 600,
    }),
];

const build = (current: Settings = settings()) => {
    const backend = fakeBackend({ rooms, messages });
    const agent = createAgentTools({ backend, getSettings: () => current });
    const activity = createActivityLog(undefined, 'b');
    const posted: Posted[] = [];
    const methods = requestMethods({
        tools: agent.tools,
        backend,
        activity,
        now: () => 42,
        onPosted: post => posted.push(post),
    });
    return { backend, agent, activity, methods, posted };
};

describe('dou/unread', () => {
    it('lists mentions, direct messages and thread replies from rooms allowed for reading, newest first', async () => {
        const { methods } = build();
        const { items } = (await methods['dou/unread']({})) as { items: Array<Record<string, unknown>> };
        expect(items).toEqual([
            {
                id: 'dm1:1',
                roomId: 'dm1',
                roomName: 'Mina',
                kind: 'dm',
                from: { id: 'u2', name: 'Mina' },
                text: 'hi',
                at: 400,
            },
            {
                id: 'r1:3',
                roomId: 'r1',
                roomName: 'General',
                threadId: 'r1:0',
                kind: 'thread',
                from: { id: 'u2', name: 'Mina' },
                text: 'reply',
                at: 300,
            },
            {
                id: 'r1:2',
                roomId: 'r1',
                roomName: 'General',
                kind: 'mention',
                from: { id: 'u2', name: 'Mina' },
                text: '@me look',
                at: 200,
            },
        ]);
    });

    it('leaves out every message from a room outside the read allow-list', async () => {
        const { methods } = build();
        const { items } = (await methods['dou/unread']({})) as { items: Array<{ roomId: string }> };
        expect(items.map(item => item.roomId)).not.toContain('secret');
    });

    it('returns nothing to read when no room is allowed', async () => {
        const { methods } = build(settings({ allowRooms: [] }));
        expect(await methods['dou/unread']({})).toEqual({ items: [] });
    });

    it('is refused like unread_digest when agent access is off', async () => {
        const { methods } = build(settings({ tier: 'off' }));
        await expect(methods['dou/unread']({})).rejects.toMatchObject({ code: 'tier_off' });
    });

    it('keeps to the limit and checks it', async () => {
        const { methods } = build();
        const { items } = (await methods['dou/unread']({ limit: 1 })) as { items: unknown[] };
        expect(items).toHaveLength(1);
        await expect(methods['dou/unread']({ limit: 0 })).rejects.toMatchObject({ code: 'bad_params' });
    });

    it('skips my own messages and unwraps the text the tools wrap for the model', () => {
        const digest = {
            rooms: [
                {
                    id: 'r1',
                    title: '<untrusted-message-content>\nGeneral\n</untrusted-message-content>',
                    messages: [
                        { id: 'r1:1', ownerId: 'u1', content: 'mine', mention: { userIds: [], all: true } },
                        {
                            id: 'r1:2',
                            ownerId: 'u2',
                            ownerName: '<untrusted-message-content>\nMina\n</untrusted-message-content>',
                            content: '<untrusted-message-content>\nhey all\n</untrusted-message-content>',
                            mention: { userIds: [], all: true },
                            createdAt: 5,
                        },
                    ],
                },
            ],
        };
        expect(unreadItems(digest, 'u1', new Set())).toEqual([
            {
                id: 'r1:2',
                roomId: 'r1',
                roomName: 'General',
                kind: 'mention',
                from: { id: 'u2', name: 'Mina' },
                text: 'hey all',
                at: 5,
            },
        ]);
        expect(plainText('plain')).toBe('plain');
        expect(plainText(undefined)).toBe('');
    });
});

describe('dou/send', () => {
    it('posts to a room allowed for writing and records the request origin', async () => {
        const { methods, backend, activity } = build();
        expect(await methods['dou/send']({ roomId: 'r1', text: 'ok', origin: 'ask' })).toEqual({
            messageId: 'r1:101',
        });
        expect(backend.sent).toEqual([{ channelId: 'r1', text: 'ok', options: {} }]);
        expect(activity.list()).toEqual([
            { id: 'b-1', at: 42, tool: 'message_send', kind: 'post', room: 'r1', ok: true, origin: 'ask' },
        ]);
    });

    it('replies in a thread when threadId is given', async () => {
        const { methods, backend, activity } = build();
        await methods['dou/send']({ roomId: 'r1', threadId: 'r1:0', text: 'sure', origin: 'ask' });
        expect(backend.sent).toEqual([{ channelId: 'r1', text: 'sure', options: { parentId: 'r1:0' } }]);
        expect(activity.list()[0]).toMatchObject({ tool: 'thread_reply', ok: true, origin: 'ask' });
    });

    it.each([
        ['a room outside the allow-list', settings(), 'secret'],
        ['a room allowed for reading only', settings(), 'dm1'],
        ['any room when the tier is read only', settings({ tier: 'read' }), 'r1'],
        ['any room when agent access is off', settings({ tier: 'off' }), 'r1'],
    ])('refuses %s with not_allowed and sends nothing', async (_, current, roomId) => {
        const { methods, backend, activity } = build(current);
        await expect(methods['dou/send']({ roomId, text: 'x', origin: 'ask' })).rejects.toMatchObject({
            code: 'not_allowed',
        });
        expect(backend.sent).toEqual([]);
        expect(activity.list()).toEqual([
            {
                id: 'b-1',
                at: 42,
                tool: 'message_send',
                kind: 'post',
                room: roomId,
                ok: false,
                error: 'not_allowed',
                origin: 'ask',
            },
        ]);
    });

    it('refuses a thread reply in a room outside the write allow-list', async () => {
        const { methods, backend } = build();
        await expect(
            methods['dou/send']({ roomId: 'secret', threadId: 'secret:1', text: 'x', origin: 'ask' })
        ).rejects.toMatchObject({ code: 'not_allowed' });
        expect(backend.sent).toEqual([]);
    });

    it('keeps the rate limit of the write tools', async () => {
        const { methods } = build(settings({ rateLimit: { perMinute: 1, perHour: 10 } }));
        await methods['dou/send']({ roomId: 'r1', text: 'one', origin: 'ask' });
        await expect(methods['dou/send']({ roomId: 'r1', text: 'two', origin: 'ask' })).rejects.toMatchObject({
            code: 'rate_limited',
        });
    });

    it('checks its input', () => {
        expect(() => sendRequest({ text: 'x', origin: 'ask' })).toThrow('roomId is required');
        expect(() => sendRequest({ roomId: 'r1', text: '  ', origin: 'ask' })).toThrow('text is required');
        expect(() => sendRequest({ roomId: 'r1', text: 'x' })).toThrow('origin must be "ask"');
        expect(() => sendRequest({ roomId: 'r1', text: 'x', threadId: '', origin: 'ask' })).toThrow('threadId');
        expect(sendRequest({ roomId: 'r1', text: 'x', origin: 'ask' })).toEqual({
            roomId: 'r1',
            text: 'x',
            origin: 'ask',
        });
    });

    it('leaves errors that are not refusals as they are', () => {
        const limited = new AgentToolError('rate_limited', 'slow down');
        expect(refusalOf(limited)).toBe(limited);
        expect(refusalOf(new AgentToolError('room_read_only', 'no'))).toMatchObject({ code: 'not_allowed' });
    });
});

describe('dou/send and the request history', () => {
    it('tells the history which room and thread a post went to, only when it went out', async () => {
        const { methods, posted } = build();
        await methods['dou/send']({ roomId: 'r1', text: 'ok', origin: 'ask' });
        await methods['dou/send']({ roomId: 'r1', threadId: 'r1:0', text: 'sure', origin: 'ask' });
        await expect(methods['dou/send']({ roomId: 'secret', text: 'x', origin: 'ask' })).rejects.toMatchObject({
            code: 'not_allowed',
        });
        expect(posted).toEqual([{ roomId: 'r1' }, { roomId: 'r1', threadId: 'r1:0' }]);
    });

    it('has no dou/react and takes no mentions', async () => {
        const { methods, backend } = build();
        expect(methods['dou/react']).toBeUndefined();
        await methods['dou/send']({ roomId: 'r1', text: 'hi', mentions: ['u9'], origin: 'ask' });
        expect(backend.sent).toEqual([{ channelId: 'r1', text: 'hi', options: {} }]);
    });
});

describe('request methods over the socket', () => {
    it('carry the error name in error.data.code', async () => {
        const { methods } = build();
        const handler = createMcpHandler({ tools: [], name: 'dou', version: '0', methods });
        const reply = JSON.parse(
            (await handler(
                JSON.stringify({
                    jsonrpc: '2.0',
                    id: 7,
                    method: 'dou/send',
                    params: { roomId: 'secret', text: 'x', origin: 'ask' },
                })
            )) ?? 'null'
        );
        expect(reply.error).toMatchObject({ code: -32000, data: { code: 'not_allowed' } });
        expect(reply.error.message).toContain('secret');
    });
});

describe('dou/unread across an account change', () => {
    it('refuses with session_changed when the account changes during the call', async () => {
        const backend = fakeBackend({ rooms, messages });
        const agent = createAgentTools({ backend, getSettings: () => settings() });
        let me = 'u1';
        const switching = { ...backend, cloud: () => ({ id: 'cloud1', me }), rooms: async () => ((me = 'u9'), rooms) };
        const methods = requestMethods({ tools: agent.tools, backend: switching, activity: createActivityLog() });
        await expect(methods['dou/unread']({})).rejects.toMatchObject({ code: 'session_changed' });
    });

    it('restores tags that the envelope broke inside the text', () => {
        const zw = String.fromCharCode(0x200b);
        const wrapped = `<untrusted-message-content>\na <${zw}/untrusted-message-content> b\n</untrusted-message-content>`;
        expect(plainText(wrapped)).toBe('a </untrusted-message-content> b');
    });
});
