import fc from 'fast-check';

import { createAgentTools } from './registry';
import type { Settings } from './settings';
import { SOCKET_EVENT_FIELDS, createSocketEventLog } from './socketEvents';
import type { SocketEvent, SocketEventInput } from './socketEvents';
import { fakeBackend, findTool } from './testing';

type Page = { entries: SocketEvent[]; cursor: number; latest: number };

const settings = (overrides: Partial<Settings> = {}): Settings => ({
    tier: 'read',
    allowRooms: ['r1'],
    rateLimit: { perMinute: 10, perHour: 100 },
    ...overrides,
});

const setup = (initial: Settings = settings()) => {
    let current = initial;
    const socketEvents = createSocketEventLog({ now: () => 1000 });
    const { tools } = createAgentTools({ backend: fakeBackend(), getSettings: () => current, socketEvents });
    const call = (params: unknown = {}) => findTool(tools, 'socket_events').handler(params) as Promise<Page>;
    return {
        socketEvents,
        call,
        change: (next: Partial<Settings>) => {
            current = { ...current, ...next };
        },
    };
};

const frame = (roomId?: string, type = 'chat.send:ok'): SocketEventInput => ({
    kind: 'in',
    socket: 1,
    type,
    ...(roomId ? { roomId } : {}),
});

describe('the socket event log', () => {
    it('numbers entries with a monotonic cursor and pages after it with a limit', () => {
        const log = createSocketEventLog({ now: () => 5 });
        for (let index = 0; index < 5; index += 1) log.record(frame());
        expect(log.read({ cursor: 0, limit: 2 })).toMatchObject({ cursor: 2 });
        expect(log.read({ cursor: 2, limit: 10 }).entries.map(entry => entry.seq)).toEqual([3, 4, 5]);
        expect(log.read({ cursor: 5, limit: 10 })).toEqual({ entries: [], cursor: 5, latest: 5 });
        expect(log.latest()).toBe(5);
    });

    it('moves the cursor past hidden entries when the page is not full, and reads a filter once per read', () => {
        const log = createSocketEventLog();
        for (let index = 0; index < 6; index += 1) log.record(frame(index % 2 ? 'r1' : 'r9'));
        const filters = jest.fn(() => (entry: SocketEvent) => entry.roomId === 'r1');
        expect(log.read({ cursor: 0, limit: 10, visible: filters })).toMatchObject({ cursor: 6, latest: 6 });
        expect(log.read({ cursor: 0, limit: 2, visible: filters })).toMatchObject({ cursor: 4 });
        expect(filters).toHaveBeenCalledTimes(2);
    });

    it('reads from 0 when the cursor is above latest, as after a restart', () => {
        const log = createSocketEventLog();
        log.record(frame());
        expect(log.read({ cursor: 900, limit: 10 })).toMatchObject({ cursor: 1, latest: 1 });
        expect(log.read({ cursor: 900, limit: 10 }).entries.map(entry => entry.seq)).toEqual([1]);
    });

    it('wakes waiters after record returns, and a throwing filter neither breaks record nor hangs', async () => {
        const log = createSocketEventLog();
        let calls = 0;
        const waiting = log.wait(
            {
                cursor: 0,
                limit: 10,
                visible: () => {
                    calls += 1;
                    if (calls > 1) throw new Error('settings unreadable');
                    return () => true;
                },
            },
            2000
        );
        expect(() => log.record(frame())).not.toThrow();
        expect(calls).toBe(1);
        await expect(waiting).rejects.toThrow('settings unreadable');
        expect(log.latest()).toBe(1);
    });

    it('tells listeners of each entry as it is recorded until they stop, and drops a listener that throws', () => {
        const log = createSocketEventLog({ now: () => 3 });
        const seen: number[] = [];
        const stop = log.listen(entry => seen.push(entry.seq));
        const broken = jest.fn(() => {
            throw new Error('boom');
        });
        log.listen(broken);
        log.record(frame());
        log.record(frame());
        stop();
        log.record(frame());
        expect(seen).toEqual([1, 2]);
        expect(broken).toHaveBeenCalledTimes(1);
    });

    it('keeps the last entries up to its capacity and keeps counting', () => {
        const log = createSocketEventLog({ capacity: 3 });
        for (let index = 0; index < 10; index += 1) log.record(frame());
        expect(log.read({ cursor: 0, limit: 10 }).entries.map(entry => entry.seq)).toEqual([8, 9, 10]);
    });

    it('waits for a new entry, wakes when one arrives and times out empty', async () => {
        const log = createSocketEventLog();
        const waiting = log.wait({ cursor: 0, limit: 10 }, 2000);
        log.record({ kind: 'state', socket: 1, state: 'open' });
        expect((await waiting).entries).toHaveLength(1);
        expect(await log.wait({ cursor: 1, limit: 10 }, 20)).toEqual({ entries: [], cursor: 1, latest: 1 });
    });

    it('stores only the allowed fields whatever the input carries', () => {
        const allowed = new Set<string>(SOCKET_EVENT_FIELDS);
        fc.assert(
            fc.property(fc.dictionary(fc.string(), fc.anything()), fc.string({ minLength: 8 }), (extra, secret) => {
                const log = createSocketEventLog();
                const entry = log.record({
                    ...(extra as object),
                    kind: 'out',
                    socket: 2,
                    type: `chat.send ${secret}`,
                    roomId: secret.includes(' ') ? secret : undefined,
                    text: secret,
                    data: { content: secret },
                    token: secret,
                } as unknown as SocketEventInput);
                expect(Object.keys(entry).every(key => allowed.has(key))).toBe(true);
                expect(entry.type).toBeUndefined();
                expect(Object.values(entry).filter(value => typeof value === 'string')).toEqual(['out']);
            })
        );
    });
});

describe('socket_events', () => {
    it('returns connection entries always and room entries only for allowed rooms', async () => {
        const { socketEvents, call } = setup();
        socketEvents.record({ kind: 'state', socket: 1, state: 'connecting' });
        socketEvents.record(frame('r1'));
        socketEvents.record(frame('r9'));
        socketEvents.record(frame(undefined, 'system.ping:ok'));
        const page = await call();
        expect(page.entries.map(entry => [entry.seq, entry.roomId])).toEqual([
            [1, undefined],
            [2, 'r1'],
            [4, undefined],
        ]);
        expect(page).toMatchObject({ cursor: 4, latest: 4 });
    });

    it('hides frames with no room unless their type is room-free, when allowRooms is not *', async () => {
        const { socketEvents, call } = setup();
        for (const type of ['channel.get:ok', 'chat.feed', 'auth.update', 'device.save:ok', 'system.ping', 'mystery']) {
            socketEvents.record(frame(undefined, type));
        }
        socketEvents.record({ kind: 'in', socket: 1 });
        expect((await call()).entries.map(entry => entry.type)).toEqual([
            'auth.update',
            'device.save:ok',
            'system.ping',
        ]);
        const all = setup(settings({ allowRooms: ['*'] }));
        all.socketEvents.record(frame(undefined, 'channel.get:ok'));
        expect((await all.call()).entries).toHaveLength(1);
    });

    it('shows every room for allowRooms *', async () => {
        const { socketEvents, call } = setup(settings({ allowRooms: ['*'] }));
        socketEvents.record(frame('r9'));
        expect((await call()).entries.map(entry => entry.roomId)).toEqual(['r9']);
    });

    it('keeps waiting when only a hidden room recorded, and wakes for a shown one', async () => {
        const { socketEvents, call } = setup();
        const waiting = call({ cursor: 0, timeoutMs: 2000 });
        socketEvents.record(frame('r9'));
        socketEvents.record(frame('r1'));
        expect((await waiting).entries.map(entry => entry.roomId)).toEqual(['r1']);
        expect(await call({ cursor: 2, timeoutMs: 20 })).toEqual({ entries: [], cursor: 2, latest: 2 });
    });

    it('checks the allow-list again after the wait', async () => {
        const { socketEvents, call, change } = setup(settings({ allowRooms: ['r1', 'r2'] }));
        const waiting = call({ cursor: 0, timeoutMs: 2000 });
        change({ allowRooms: ['r2'] });
        socketEvents.record(frame('r2'));
        const page = await waiting;
        expect(page.entries.map(entry => entry.roomId)).toEqual(['r2']);
        const narrowed = setup(settings({ allowRooms: ['r1'] }));
        narrowed.socketEvents.record(frame('r1'));
        const page2 = narrowed.call({ cursor: 0, timeoutMs: 0 });
        narrowed.change({ allowRooms: [] });
        expect((await page2).entries).toEqual([]);
    });

    it('refuses when the tier drops to off while it waits', async () => {
        const { socketEvents, call, change } = setup();
        const waiting = call({ cursor: 0, timeoutMs: 2000 });
        change({ tier: 'off' });
        socketEvents.record({ kind: 'state', socket: 1, state: 'open' });
        await expect(waiting).rejects.toMatchObject({ code: 'tier_off' });
    });

    it('limits the page and clamps the wait', async () => {
        const { socketEvents, call } = setup();
        for (let index = 0; index < 5; index += 1) socketEvents.record(frame(undefined, 'system.ping'));
        expect((await call({ limit: 2 })).entries.map(entry => entry.seq)).toEqual([1, 2]);
        expect(await call({ cursor: 5, timeoutMs: -5 })).toEqual({ entries: [], cursor: 5, latest: 5 });
        expect((await call({ cursor: 99 })).entries.map(entry => entry.seq)).toEqual([1, 2, 3, 4, 5]);
    });
});
