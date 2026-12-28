import { createAgentTools } from './registry';
import type { Settings } from './settings';
import { fakeBackend, fakeMessage, findTool } from './testing';

const config: Settings = { tier: 'read', allowRooms: ['r1'], rateLimit: { perMinute: 10, perHour: 100 } };

const setup = (settings: Settings = config) => {
    const backend = fakeBackend();
    const { tools, dispose } = createAgentTools({ backend, getSettings: () => settings });
    const call = (name: string, params: unknown = {}) => findTool(tools, name).handler(params);
    return { backend, call, dispose };
};

type Page = { events: Array<{ seq: number; kind: string; message: { id: string; kinds: string[] } }>; cursor: number };

const incoming = (id: string, channelId = 'r1', extra: Record<string, unknown> = {}) => ({
    message: fakeMessage({ id, channelId, ...extra }),
    isDirect: false,
    repliesToMe: false,
});

describe('events', () => {
    it('lists new messages in allowed rooms with a monotonic cursor', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1'));
        backend.emit(incoming('r1:2'));
        const first = (await call('events_list')) as Page;
        expect(first.events.map(event => [event.seq, event.kind])).toEqual([
            [1, 'room'],
            [2, 'room'],
        ]);
        expect(first.cursor).toBe(2);
        backend.emit(incoming('r1:3'));
        const next = (await call('events_list', { since: first.cursor })) as Page;
        expect(next.events.map(event => event.seq)).toEqual([3]);
        expect((await call('events_list', { since: 3 })) as Page).toMatchObject({ events: [], cursor: 3 });
    });

    it('classifies mentions, direct messages and replies, and drops own and unrelated messages', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1', 'r1', { mention: { userIds: ['u1'], all: false } }));
        backend.emit({ ...incoming('r1:2', 'r1'), isDirect: true });
        backend.emit({ ...incoming('r1:3', 'r1'), repliesToMe: true });
        backend.emit(incoming('r9:4', 'r9'));
        backend.emit(incoming('r1:5', 'r1', { ownerId: 'u1' }));
        const page = (await call('events_list')) as Page;
        expect(page.events.map(event => [event.message.id, event.kind])).toEqual([
            ['r1:1', 'mention'],
            ['r1:2', 'dm'],
            ['r1:3', 'thread_reply'],
        ]);
    });

    it('hides mentions and direct messages of rooms outside the allow-list', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r9:1', 'r9', { mention: { userIds: ['u1'], all: false } }));
        backend.emit({ ...incoming('r9:2', 'r9'), isDirect: true });
        expect(((await call('events_list')) as Page).events).toEqual([]);
    });

    it('events_wait returns at once when events exist, wakes on a new one, and times out empty', async () => {
        const { backend, call } = setup();
        const waiting = call('events_wait', { since: 0, timeoutMs: 2000 }) as Promise<Page>;
        backend.emit(incoming('r1:1'));
        expect((await waiting).events).toHaveLength(1);
        expect(((await call('events_wait', { since: 0, timeoutMs: 2000 })) as Page).events).toHaveLength(1);
        expect(await call('events_wait', { since: 1, timeoutMs: 20 })).toEqual({ events: [], cursor: 1 });
    });

    it('keeps only the newest entries and stops listening after dispose', async () => {
        const { backend, call, dispose } = setup();
        for (let i = 1; i <= 520; i += 1) backend.emit(incoming(`r1:${i}`));
        const page = (await call('events_list', { since: 0, limit: 200 })) as Page;
        expect(page.events[0].seq).toBe(21);
        dispose();
        backend.emit(incoming('r1:999'));
        expect(((await call('events_list', { since: 520 })) as Page).events).toEqual([]);
    });

    it('says which sequence numbers left the buffer before the reader asked for them', async () => {
        const { backend, call } = setup();
        for (let i = 1; i <= 520; i += 1) backend.emit(incoming(`r1:${i}`));
        const page = (await call('events_list', { since: 5, limit: 3 })) as Page & { lost?: unknown };
        expect(page.lost).toEqual({ from: 6, to: 20 });
        expect(page.events.map(event => event.seq)).toEqual([21, 22, 23]);
        const next = (await call('events_list', { since: page.cursor, limit: 1 })) as Page & { lost?: unknown };
        expect(next.lost).toBeUndefined();
        expect((await call('events_list', { since: 3 })) as Page).toMatchObject({ lost: { from: 4, to: 20 } });
    });

    it('reports no loss for events of rooms the reader may not read', async () => {
        const { backend, call } = setup();
        for (let i = 1; i <= 520; i += 1) backend.emit({ ...incoming(`r9:${i}`, 'r9'), isDirect: true });
        expect(await call('events_list', { since: 0 })).toEqual({ events: [], cursor: 20 });
        backend.emit(incoming('r1:1'));
        for (let i = 521; i <= 1030; i += 1) backend.emit({ ...incoming(`r9:${i}`, 'r9'), isDirect: true });
        expect(await call('events_list', { since: 20 })).toMatchObject({ events: [], lost: { from: 21, to: 521 } });
    });

    it('reads from the start when the cursor is from before a restart', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1'));
        const page = (await call('events_list', { since: 400 })) as Page;
        expect(page.events.map(event => event.seq)).toEqual([1]);
        expect(page.cursor).toBe(1);
    });

    it('events_wait returns a known loss at once instead of waiting out the timeout', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1'));
        for (let i = 2; i <= 501; i += 1) backend.emit({ ...incoming(`r9:${i}`, 'r9'), isDirect: true });
        const started = Date.now();
        const page = await call('events_wait', { since: 0, timeoutMs: 2000 });
        expect(page).toEqual({ events: [], cursor: 1, lost: { from: 1, to: 1 } });
        expect(Date.now() - started).toBeLessThan(1000);
    });

    it('lists my own messages only when asked, marked own and with the kinds they would have', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1'));
        backend.emit(incoming('r1:2', 'r1', { ownerId: 'u1', mention: { userIds: ['u1'], all: false } }));
        backend.emit({ ...incoming('r1:3', 'r1', { ownerId: 'u9' }), isOwn: true });
        type Listed = { events: Array<{ seq: number; kind: string; own?: boolean }>; cursor: number };
        const plain = (await call('events_list')) as Listed;
        expect(plain.events.map(event => event.seq)).toEqual([1]);
        const withOwn = (await call('events_list', { includeOwn: true })) as Listed;
        expect(withOwn.events.map(event => [event.seq, event.kind, event.own === true])).toEqual([
            [1, 'room', false],
            [2, 'mention', true],
            [3, 'room', true],
        ]);
    });

    it('does not report evicted own messages as lost to a reader that did not ask for them', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1'));
        for (let n = 2; n <= 503; n += 1) backend.emit(incoming(`r1:${n}`, 'r1', { ownerId: 'u1' }));
        type Listed = { events: unknown[]; lost?: { from: number; to: number } };
        expect(((await call('events_list', { since: 1 })) as Listed).lost).toBeUndefined();
        const waited = (await call('events_wait', { since: 1, timeoutMs: 20 })) as Listed;
        expect(waited.events).toEqual([]);
        expect(waited.lost).toBeUndefined();
        const asked = (await call('events_list', { since: 1, includeOwn: true, limit: 1 })) as Listed;
        expect(asked.lost).toEqual({ from: 2, to: 3 });
        expect(((await call('events_list', { since: 0 })) as Listed).lost).toEqual({ from: 1, to: 1 });
    });

    it('calls a message that mentions me under the id I joined the room with a mention', async () => {
        const { backend, call } = setup();
        const mention = { userIds: ['u9'], all: false };
        backend.emit({ ...incoming('r1:1', 'r1', { mention }), mentionsMe: true });
        backend.emit({ ...incoming('r1:2', 'r1', { ownerId: 'u9', mention }), mentionsMe: true, isOwn: true });
        const listed = (await call('events_list', { includeOwn: true })) as {
            events: Array<{ kind: string; own?: boolean }>;
        };
        expect(listed.events.map(event => [event.kind, event.own === true])).toEqual([
            ['mention', false],
            ['mention', true],
        ]);
    });

    it('events_wait wakes on my own message only when asked', async () => {
        const { backend, call } = setup();
        const quiet = call('events_wait', { since: 0, timeoutMs: 30 }) as Promise<Page>;
        const asked = call('events_wait', { since: 0, timeoutMs: 2000, includeOwn: true }) as Promise<Page>;
        backend.emit(incoming('r1:1', 'r1', { ownerId: 'u1' }));
        expect((await asked).events.map(event => event.seq)).toEqual([1]);
        expect((await quiet).events).toEqual([]);
    });

    it('lists a status change in sequence with the messages, and a room that left only where it may be read', async () => {
        const { backend, call } = setup();
        const scope = { cloudId: 'c1', userId: 'u1' };
        backend.emitStatus({ state: 'ready', scope });
        backend.emit({ ...incoming('r1:1'), cloudId: 'c1' });
        backend.emitStatus({ state: 'invalidated', scope, reason: 'room-left', channelId: 'hidden' });
        backend.emitStatus({ state: 'invalidated', scope, reason: 'room-left', channelId: 'r1' });
        backend.emitStatus({ state: 'disconnected', scope });
        const listed = (await call('events_list')) as {
            events: Array<{ seq: number; kind: string; cloudId?: string; status?: { state: string } }>;
        };
        expect(listed.events.map(event => [event.seq, event.kind, event.status?.state ?? event.cloudId])).toEqual([
            [1, 'status', 'ready'],
            [2, 'room', 'c1'],
            [4, 'status', 'invalidated'],
            [5, 'status', 'disconnected'],
        ]);
    });

    it('stops listing the messages of a scope once it ended, and keeps the status changes', async () => {
        const { backend, call } = setup();
        const scope = { cloudId: 'c1', userId: 'u1' };
        backend.emitStatus({ state: 'ready', scope });
        backend.emit(incoming('r1:1'));
        backend.emitGap({ channelId: 'r1', from: 2, to: 9, reason: 'capped' });
        backend.emitStatus({ state: 'invalidated', scope, reason: 'room-left', channelId: 'r1' });
        expect(((await call('events_list')) as { events: unknown[] }).events).toHaveLength(4);
        backend.emitStatus({ state: 'invalidated', scope, reason: 'account-changed' });
        backend.emit(incoming('r1:2'));
        const listed = (await call('events_list')) as { events: Array<{ seq: number; kind: string }>; lost?: unknown };
        expect(listed.events.map(event => [event.seq, event.kind])).toEqual([
            [1, 'status'],
            [4, 'status'],
            [5, 'status'],
            [6, 'room'],
        ]);
        expect(listed.lost).toBeUndefined();
    });

    it('knows my own message by who is signed in now, not by who was when the engine started', async () => {
        const who = { id: 'cloud1', me: 'u1' };
        const backend = { ...fakeBackend(), cloud: () => who };
        const { tools, dispose } = createAgentTools({ backend, getSettings: () => config });
        const call = (name: string, params: unknown = {}) => findTool(tools, name).handler(params);
        who.me = 'u7';
        backend.emit(incoming('r1:1', 'r1', { ownerId: 'u1', mention: { userIds: ['u7'], all: false } }));
        backend.emit(incoming('r1:2', 'r1', { ownerId: 'u7' }));
        const listed = (await call('events_list')) as { events: Array<{ seq: number; kind: string }> };
        expect(listed.events.map(event => [event.seq, event.kind])).toEqual([[1, 'mention']]);
        dispose();
    });

    it('says the current state on every page, whatever the cursor', async () => {
        const { backend, call } = setup();
        const scope = { cloudId: 'c1', userId: 'u1' };
        expect(await call('events_list')).not.toHaveProperty('status');
        backend.emitStatus({ state: 'ready', scope });
        backend.emitStatus({ state: 'invalidated', scope, reason: 'room-left', channelId: 'r1' });
        expect(await call('events_list', { since: 2 })).toMatchObject({
            events: [],
            status: { state: 'ready', scope },
        });
        expect(await call('events_wait', { since: 2, timeoutMs: 0 })).toMatchObject({ status: { state: 'ready' } });
    });

    it('replays a room for one reader without putting anything in the log', async () => {
        const base = fakeBackend();
        const gap = { channelId: 'r1', from: 2, to: 9, reason: 'capped' as const };
        const replayable = (channelId: string) => ({
            head: 12,
            messages: [
                incoming(`${channelId}:11`, channelId),
                { ...incoming(`${channelId}:12`, channelId, { ownerId: 'u1' }), isOwn: true },
            ],
            gaps: [gap],
        });
        const backend = {
            ...base,
            subscribe: (...args: Parameters<typeof base.subscribe>) =>
                Object.assign(base.subscribe(...args), { replay: async (channelId: string) => replayable(channelId) }),
        };
        const agent = createAgentTools({ backend, getSettings: () => config });
        const replayed = await agent.replay('r1', 1);
        expect(replayed.head).toBe(12);
        expect(replayed.events.map(event => [event.kind, 'own' in event && event.own === true])).toEqual([
            ['gap', false],
            ['room', false],
            ['room', true],
        ]);
        expect(await agent.replay('hidden', 1)).toEqual({ head: null, reason: 'not-readable', events: [] });
        const off = createAgentTools({ backend, getSettings: () => ({ ...config, tier: 'off' }) });
        expect(await off.replay('r1', 1)).toEqual({ head: null, reason: 'not-readable', events: [] });
        off.dispose();
        const listed = (await findTool(agent.tools, 'events_list').handler({})) as { events: unknown[] };
        expect(listed.events).toEqual([]);
        agent.dispose();
    });

    it('wakes a wait on a status change and counts an evicted one as lost', async () => {
        const { backend, call } = setup();
        const scope = { cloudId: 'c1', userId: 'u1' };
        const waiting = call('events_wait', { since: 0, timeoutMs: 2000 }) as Promise<{
            events: Array<{ kind: string }>;
        }>;
        backend.emitStatus({ state: 'disconnected', scope });
        expect((await waiting).events.map(event => event.kind)).toEqual(['status']);
        for (let n = 1; n <= 500; n += 1) {
            backend.emit(incoming(`hidden:${n}`, 'hidden', { mention: { userIds: ['u1'], all: false } }));
        }
        expect(await call('events_list', { since: 0, limit: 1 })).toMatchObject({ lost: { from: 1, to: 1 } });
    });

    it('lists a coverage gap in sequence with the messages, for allowed rooms only', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1'));
        backend.emitGap({ channelId: 'r1', from: 2, to: 70, reason: 'capped' });
        backend.emitGap({ channelId: 'r9', from: 2, to: 70, reason: 'capped' });
        backend.emit(incoming('r1:71'));
        const page = (await call('events_list')) as { events: Array<{ seq: number; kind: string; gap?: unknown }> };
        expect(page.events.map(event => [event.seq, event.kind])).toEqual([
            [1, 'room'],
            [2, 'gap'],
            [4, 'room'],
        ]);
        expect(page.events[1].gap).toEqual({ channelId: 'r1', from: 2, to: 70, reason: 'capped' });
    });

    it('events_wait wakes on a coverage gap', async () => {
        const { backend, call } = setup();
        const waiting = call('events_wait', { since: 0, timeoutMs: 2000 }) as Promise<Page>;
        backend.emitGap({ channelId: 'r1', from: 2, to: 70, reason: 'unread' });
        expect((await waiting).events.map(event => event.kind)).toEqual(['gap']);
    });

    it('events_list refuses when the tier is off', async () => {
        const { call } = setup({ ...config, tier: 'off' });
        await expect(call('events_list')).rejects.toMatchObject({ code: 'tier_off' });
    });

    it('events_wait refuses when the tier drops to off while it waits', async () => {
        const live: Settings = { ...config };
        const { backend, call } = setup(live);
        const waiting = call('events_wait', { since: 0, timeoutMs: 2000 }) as Promise<Page>;
        live.tier = 'off';
        backend.emit(incoming('r1:1'));
        await expect(waiting).rejects.toMatchObject({ code: 'tier_off' });
    });

    it('events_wait keeps waiting when only a hidden room pushed', async () => {
        const { backend, call } = setup();
        const waiting = call('events_wait', { since: 0, timeoutMs: 50 }) as Promise<Page>;
        backend.emit(incoming('r9:1', 'r9', { mention: { userIds: ['u1'], all: false } }));
        backend.emit(incoming('r1:2'));
        expect((await waiting).events.map(event => event.message.id)).toEqual(['r1:2']);
    });

    it('tail returns the last visible events', async () => {
        const { backend, call } = setup();
        backend.emit(incoming('r1:1'));
        backend.emit(incoming('r9:2', 'r9', { isDirect: true } as never));
        backend.emit(incoming('r1:3'));
        const page = (await call('events_list', { tail: true, limit: 2 })) as Page;
        expect(page.events.map(event => event.message.id)).toEqual(['r1:1', 'r1:3']);
    });
});
