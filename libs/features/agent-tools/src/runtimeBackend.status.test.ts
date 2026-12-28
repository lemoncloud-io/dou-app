import type { AgentCoverageGap, AgentSourceStatus } from './backend';
import { runtimeBackend } from './runtimeBackend';
import type { RuntimeChannel, RuntimeChat, RuntimeLastChat, RuntimeSurface } from './runtimeBackend';

const chat = (chatNo: number, extra: Partial<RuntimeChat> = {}): RuntimeChat => ({
    id: `r1:${chatNo}`,
    channelId: 'r1',
    chatNo,
    ownerId: 'u2',
    owner$: { id: 'u2', name: 'Ping' },
    content: 'hi',
    ...extra,
});

const room = (id: string, chatNo = 5): RuntimeChannel => ({ id, name: id, stereo: 'public', chatNo });

const build = (
    before: (world: { up: boolean; listFails: boolean; channels: RuntimeChannel[] }) => void = () => undefined
) => {
    const world = {
        kind: 'cloud',
        cloudId: 'c1',
        uids: { c1: 'u1', c2: 'u1-in-c2' } as Record<string, string | null>,
        up: true,
        listFails: false,
        syncFails: false,
        channels: [room('r1')],
        chats: [] as RuntimeChat[],
        holdRead: null as Promise<void> | null,
    };
    before(world);
    let observer: ((result: RuntimeLastChat[]) => void) | undefined;
    const lists = { count: 0 };
    const surface: RuntimeSurface = {
        session: {
            getActiveServerContext: () => ({ kind: world.kind, cloudId: world.cloudId, siteId: 's1' }),
            getIdentityContext: () => ({ userId: 'stale' }),
            getUidInCloud: cloudId => world.uids[cloudId] ?? null,
        },
        connection: { getRuntimeSocketState: () => ({ isConnected: world.up, isVerified: world.up }) },
        data: {
            getCloudRepositories: () => ({
                chat: {
                    cacheRead: async () => null,
                    cacheReadList: async query => {
                        if (world.holdRead) await world.holdRead;
                        return { list: world.chats.filter(item => item.channelId === query.channelId) };
                    },
                    refreshList: async () => ({ fetchedCount: 0, latestNo: 0 }),
                    setReaction: async () => undefined,
                    observeLastList: (_ids, callback) => {
                        observer = callback;
                        return () => undefined;
                    },
                },
                channel: {
                    fetchList: async () => {
                        lists.count += 1;
                        if (world.listFails) throw new Error('down');
                        return { list: world.syncFails ? world.channels.slice(0, 1) : world.channels };
                    },
                    syncChannels: async () => {
                        lists.count += 1;
                        if (world.listFails || world.syncFails) throw new Error('down');
                        return { syncedAt: 1 };
                    },
                    cacheReadList: async () => ({ list: world.channels }),
                },
                user: {
                    refreshList: async () => undefined,
                    cacheRead: async () => null,
                    cacheReadList: async () => ({ list: [] }),
                },
                profile: { cacheRead: async () => null, refreshItem: async () => undefined },
                join: { cacheReadList: async () => ({ list: [] }) },
            }),
            sendChatInCloud: async () => chat(1),
        },
    };
    const statuses: AgentSourceStatus[] = [];
    const delivered: Array<[string, string | undefined]> = [];
    const gaps: AgentCoverageGap[] = [];
    const subscription = runtimeBackend(surface).subscribe(
        incoming => delivered.push([incoming.message.id, incoming.cloudId]),
        {
            onStatus: status => statuses.push(status),
            onGap: gap => gaps.push(gap),
        }
    );
    const states = () =>
        statuses.map(status => [status.state, status.scope.cloudId, status.reason ?? status.channelId]);
    const stop = (): void => subscription();
    const replay = (channelId: string, after: number) =>
        subscription.replay ? subscription.replay(channelId, after) : Promise.reject(new Error('no replay'));
    return {
        world,
        stop,
        replay,
        statuses,
        states,
        delivered,
        gaps,
        lists,
        emit: (result: RuntimeLastChat[]) => observer?.(result),
    };
};

const settle = (ms = 0) => jest.advanceTimersByTimeAsync(ms);

describe('runtimeBackend source status', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('says catching-up, then ready once the rooms of the scope are listed', async () => {
        const source = build();
        await settle();
        expect(source.statuses).toEqual([
            { state: 'catching-up', scope: { cloudId: 'c1', userId: 'u1' } },
            { state: 'ready', scope: { cloudId: 'c1', userId: 'u1' } },
        ]);
        source.stop();
    });

    it('does not leave ready for a message that arrives while it is ready, and names the cloud on it', async () => {
        const source = build();
        await settle();
        source.world.chats = [chat(6)];
        source.emit([{ channelId: 'r1', lastNo: 6, chat: chat(6) }]);
        await settle();
        expect(source.delivered).toEqual([['r1:6', 'c1']]);
        expect(source.statuses.map(status => status.state)).toEqual(['catching-up', 'ready']);
        source.stop();
    });

    it('names the cloud on a coverage gap', async () => {
        const source = build();
        await settle();
        source.world.chats = [chat(70)];
        source.emit([{ channelId: 'r1', lastNo: 70, chat: chat(70) }]);
        await settle();
        expect(source.gaps[0]).toMatchObject({ channelId: 'r1', reason: 'capped', cloudId: 'c1' });
        source.stop();
    });

    it('stays ready while messages of two rooms are read at different speeds', async () => {
        const source = build(world => {
            world.channels = [room('r1'), room('r2')];
        });
        await settle();
        let release: () => void = () => undefined;
        const held = new Promise<void>(resolve => (release = resolve));
        source.world.chats = [chat(6), chat(6, { id: 'r2:6', channelId: 'r2' })];
        source.emit([{ channelId: 'r1', lastNo: 6, chat: chat(6) }]);
        await settle();
        source.world.holdRead = held;
        source.emit([{ channelId: 'r2', lastNo: 6, chat: chat(6, { id: 'r2:6', channelId: 'r2' }) }]);
        await settle();
        source.world.holdRead = null;
        source.world.chats = [chat(7), chat(6, { id: 'r2:6', channelId: 'r2' })];
        source.emit([{ channelId: 'r1', lastNo: 7, chat: chat(7) }]);
        await settle();
        expect(source.delivered.map(([id]) => id)).toEqual(['r1:6', 'r1:7']);
        release();
        await settle();
        expect(source.statuses.map(status => status.state)).toEqual(['catching-up', 'ready']);
        source.stop();
    });

    it('says catching-up before the rooms are listed, and stays there while the listing fails', async () => {
        const source = build(world => {
            world.listFails = true;
        });
        await settle(5000);
        expect(source.states()).toEqual([['catching-up', 'c1', undefined]]);
        source.world.listFails = false;
        await settle(5000);
        expect(source.states().slice(1)).toEqual([['ready', 'c1', undefined]]);
        source.stop();
    });

    it('says disconnected from the start when the engine starts with no connection', async () => {
        const offline = build(world => {
            world.up = false;
        });
        await settle(1000);
        expect(offline.states()).toEqual([['disconnected', 'c1', undefined]]);
        offline.world.up = true;
        await settle(1000);
        expect(offline.states().slice(1)).toEqual([
            ['catching-up', 'c1', undefined],
            ['ready', 'c1', undefined],
        ]);
        offline.stop();
    });

    it('ends the scope on a cloud switch, drops the delivery in flight and starts the new scope from its own numbers', async () => {
        const source = build();
        await settle();
        let release: () => void = () => undefined;
        source.world.holdRead = new Promise(resolve => (release = resolve));
        source.world.chats = [chat(6)];
        source.emit([{ channelId: 'r1', lastNo: 6, chat: chat(6) }]);
        await settle();
        source.world.cloudId = 'c2';
        source.world.channels = [room('r1', 40)];
        release();
        source.world.holdRead = null;
        await settle();
        expect(source.delivered).toEqual([]);
        expect(source.statuses.slice(2)).toEqual([
            { state: 'invalidated', scope: { cloudId: 'c1', userId: 'u1' }, reason: 'cloud-changed' },
            { state: 'catching-up', scope: { cloudId: 'c2', userId: 'u1-in-c2' } },
            { state: 'ready', scope: { cloudId: 'c2', userId: 'u1-in-c2' } },
        ]);
        source.world.chats = [chat(41)];
        source.emit([{ channelId: 'r1', lastNo: 41, chat: chat(41) }]);
        await settle();
        expect(source.delivered).toEqual([['r1:41', 'c2']]);
        expect(source.gaps).toEqual([]);
        source.stop();
    });

    it('reports one cloud change for a switch whose new identity arrives a moment after the cloud id', async () => {
        const source = build();
        await settle();
        source.world.uids['c2'] = null;
        source.world.cloudId = 'c2';
        await settle(1000);
        expect(source.states().slice(2)).toEqual([['invalidated', 'c1', 'cloud-changed']]);
        source.world.uids['c2'] = 'u1-in-c2';
        await settle(1000);
        expect(source.states().slice(3)).toEqual([
            ['catching-up', 'c2', undefined],
            ['ready', 'c2', undefined],
        ]);
        source.stop();
    });

    it('notices a sign-out with no message to prompt it, and starts again when someone signs in', async () => {
        const source = build();
        await settle();
        source.world.uids['c1'] = null;
        await settle(1000);
        expect(source.states().slice(2)).toEqual([['invalidated', 'c1', 'signed-out']]);
        source.emit([{ channelId: 'r1', lastNo: 9, chat: chat(9) }]);
        await settle();
        expect(source.delivered).toEqual([]);
        source.world.uids['c1'] = 'u7';
        await settle(1000);
        expect(source.statuses.slice(3)).toEqual([
            { state: 'catching-up', scope: { cloudId: 'c1', userId: 'u7' } },
            { state: 'ready', scope: { cloudId: 'c1', userId: 'u7' } },
        ]);
        source.stop();
    });

    it('calls a sign-out from a cloud a sign-out, although the cloud falls back to the relay with it', async () => {
        const source = build();
        await settle();
        source.world.kind = 'relay';
        await settle(1000);
        expect(source.states().slice(2)).toEqual([['invalidated', 'c1', 'signed-out']]);
        await settle(60_000);
        expect(source.statuses).toHaveLength(3);
        source.stop();
    });

    it("starts a new scope from that scope's connection, not the one before it", async () => {
        const source = build();
        await settle();
        source.world.up = false;
        await settle(1000);
        source.world.up = true;
        source.world.cloudId = 'c2';
        source.emit([{ channelId: 'r1', lastNo: 9, chat: chat(9) }]);
        await settle();
        expect(source.states().slice(3)).toEqual([
            ['invalidated', 'c1', 'cloud-changed'],
            ['catching-up', 'c2', undefined],
            ['ready', 'c2', undefined],
        ]);
        source.stop();
    });

    it('calls a different signed-in user in the same cloud an account change', async () => {
        const source = build();
        await settle();
        source.world.uids['c1'] = 'u7';
        await settle(1000);
        expect(source.states()[2]).toEqual(['invalidated', 'c1', 'account-changed']);
        source.stop();
    });

    it('says disconnected, and after the connection is back lists the rooms again before it says ready', async () => {
        const source = build();
        await settle();
        source.world.up = false;
        await settle(2000);
        expect(source.states().slice(2)).toEqual([['disconnected', 'c1', undefined]]);
        const listed = source.lists.count;
        source.world.listFails = true;
        source.world.up = true;
        await settle(1000);
        expect(source.states().slice(3)).toEqual([['catching-up', 'c1', undefined]]);
        expect(source.lists.count).toBeGreaterThan(listed);
        source.world.listFails = false;
        await settle(5000);
        expect(source.states().slice(4)).toEqual([['ready', 'c1', undefined]]);
        source.stop();
    });

    it('stays catching-up after a reconnect while a read is in flight', async () => {
        const source = build();
        await settle();
        source.world.up = false;
        await settle(1000);
        let release: () => void = () => undefined;
        source.world.holdRead = new Promise(resolve => (release = resolve));
        source.world.chats = [chat(6)];
        source.emit([{ channelId: 'r1', lastNo: 6, chat: chat(6) }]);
        source.world.up = true;
        await settle(1000);
        expect(source.states().slice(3)).toEqual([['catching-up', 'c1', undefined]]);
        release();
        source.world.holdRead = null;
        await settle();
        expect(source.delivered).toEqual([['r1:6', 'c1']]);
        expect(source.states().slice(4)).toEqual([['ready', 'c1', undefined]]);
        source.stop();
    });

    it('names a room that left a synced list, keeps the state, and keeps the room number for a return', async () => {
        const source = build(world => {
            world.channels = [room('r1'), room('r2')];
        });
        await settle();
        source.world.channels = [room('r1')];
        await settle(60_000);
        expect(source.statuses).toHaveLength(2);
        await settle(60_000);
        expect(source.statuses.slice(2)).toEqual([
            { state: 'invalidated', scope: { cloudId: 'c1', userId: 'u1' }, reason: 'room-left', channelId: 'r2' },
        ]);
        source.world.channels = [room('r1'), room('r2', 9)];
        await settle(60_000);
        source.world.chats = [chat(9, { id: 'r2:9', channelId: 'r2' })];
        source.emit([{ channelId: 'r2', lastNo: 9, chat: chat(9, { id: 'r2:9', channelId: 'r2' }) }]);
        await settle();
        expect(source.delivered).toEqual([['r2:9', 'c1']]);
        expect(source.statuses.slice(3)).toEqual([]);
        source.stop();
    });

    it('does not call a room left for one listing that misses it, or for a room still being created', async () => {
        const source = build(world => {
            world.channels = [room('r1'), room('r2')];
        });
        await settle();
        source.world.channels = [room('r1'), room('optimistic-channel-1')];
        await settle(60_000);
        source.world.channels = [room('r1'), room('r2')];
        await settle(120_000);
        expect(source.statuses).toHaveLength(2);
        source.stop();
    });

    it('does not call a room left, or stop watching it, when the list came from the fallback that can miss rooms', async () => {
        const source = build(world => {
            world.channels = [room('r1'), room('r2')];
        });
        await settle();
        source.world.syncFails = true;
        await settle(60_000);
        expect(source.statuses).toHaveLength(2);
        source.world.chats = [chat(6, { id: 'r2:6', channelId: 'r2' })];
        source.emit([{ channelId: 'r2', lastNo: 6, chat: chat(6, { id: 'r2:6', channelId: 'r2' }) }]);
        await settle();
        expect(source.delivered).toEqual([['r2:6', 'c1']]);
        source.stop();
    });

    it('hands a reader the messages after the number it stopped at, up to the number live delivery continues from', async () => {
        const source = build();
        await settle();
        source.world.chats = [chat(3), chat(4), chat(5)];
        const replayed = await source.replay('r1', 3);
        expect(replayed.head).toBe(5);
        expect(replayed.messages.map(incoming => [incoming.message.id, incoming.cloudId])).toEqual([
            ['r1:4', 'c1'],
            ['r1:5', 'c1'],
        ]);
        expect(replayed.gaps).toEqual([]);
        expect(await source.replay('r1', 5)).toEqual({ head: 5, messages: [], gaps: [] });
        expect(await source.replay('r1', 9)).toEqual({ head: 5, messages: [], gaps: [] });
        expect(source.delivered).toEqual([]);
        source.stop();
    });

    it('answers a start far behind with the newest 50 and a gap for the rest', async () => {
        const source = build(world => {
            world.channels = [room('r1', 120)];
        });
        await settle();
        source.world.chats = Array.from({ length: 50 }, (_, index) => chat(71 + index));
        const replayed = await source.replay('r1', 10);
        expect(replayed.head).toBe(120);
        expect(replayed.messages).toHaveLength(50);
        expect(replayed.messages[0]?.message.chatNo).toBe(71);
        expect(replayed.gaps).toEqual([{ channelId: 'r1', from: 11, to: 70, reason: 'capped', cloudId: 'c1' }]);
        source.stop();
    });

    it('holds a replay asked before the rooms are listed until they are, and gives up after a wait', async () => {
        const source = build(world => {
            world.listFails = true;
        });
        await settle();
        source.world.chats = [chat(4), chat(5)];
        const early = source.replay('r1', 3);
        await settle(2_000);
        source.world.listFails = false;
        await settle(60_000);
        const replayed = await early;
        expect(replayed.head).toBe(5);
        expect(replayed.messages.map(incoming => incoming.message.chatNo)).toEqual([4, 5]);
        source.world.listFails = true;
        source.world.up = false;
        await settle(2_000);
        source.world.up = true;
        await settle(2_000);
        const late = source.replay('r1', 3);
        await settle(11_000);
        expect(await late).toEqual({ head: null, reason: 'not-ready', messages: [], gaps: [] });
        source.stop();
    });

    it('does not follow a room it does not watch, and drops a replay the scope outlived', async () => {
        const source = build();
        await settle();
        expect(await source.replay('elsewhere', 0)).toEqual({
            head: null,
            reason: 'not-watched',
            messages: [],
            gaps: [],
        });
        let release: () => void = () => undefined;
        source.world.holdRead = new Promise(resolve => (release = resolve));
        source.world.chats = [chat(4), chat(5)];
        const pending = source.replay('r1', 3);
        await settle();
        source.world.cloudId = 'c2';
        release();
        source.world.holdRead = null;
        await settle();
        expect(await pending).toEqual({ head: null, reason: 'not-ready', messages: [], gaps: [] });
        source.stop();
    });

    it('says nothing after it is stopped', async () => {
        const source = build();
        await settle();
        source.stop();
        source.world.cloudId = 'c2';
        source.world.up = false;
        await settle(5000);
        expect(source.statuses).toHaveLength(2);
    });
});
