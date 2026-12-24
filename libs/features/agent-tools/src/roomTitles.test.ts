import { RELAY_CLOUD_ID } from '@chatic/runtime';

import { NAME_FRESH_MS, NAME_RETRY_MS, NAME_WAIT_MS, createRoomTitles, type TitledRoom } from './roomTitles';

type People = Record<string, { nick?: string; name?: string }>;

const dm = (overrides: Partial<TitledRoom> = {}): TitledRoom => ({
    id: 'd2',
    name: '',
    stereo: 'dm',
    memberIds: ['me', 'u2'],
    sid: 's1',
    ...overrides,
});

const world = ({ profiles = {}, users = {} }: { profiles?: People; users?: People } = {}) => {
    const server = { profiles, users };
    const cache: { profiles: People; users: People } = { profiles: {}, users: {} };
    const asked: string[] = [];
    let running = 0;
    let most = 0;
    let held: Promise<void> | undefined;
    const answer = async (request: string, land: () => void): Promise<void> => {
        asked.push(request);
        running += 1;
        most = Math.max(most, running);
        await (held ?? Promise.resolve());
        running -= 1;
        land();
    };
    const repositories = {
        profile: {
            cacheRead: async (id: string) => cache.profiles[id] ?? null,
            refreshItem: (id: string) =>
                answer(`profile ${id}`, () => {
                    if (!server.profiles[id]) throw new Error('404 NOT FOUND');
                    cache.profiles[id] = server.profiles[id];
                }),
        },
        user: {
            cacheRead: async (id: string) => cache.users[id] ?? null,
            refreshList: ({ channelId }: { channelId: string }) =>
                answer(`roster ${channelId}`, () => {
                    Object.assign(cache.users, server.users);
                }),
        },
    };
    const titlesOf = createRoomTitles();
    return {
        server,
        cache,
        asked,
        most: () => most,
        hold: () => {
            let release = (): void => undefined;
            held = new Promise(resolve => {
                release = resolve;
            });
            return () => release();
        },
        titles: async (rooms: TitledRoom[], scope: { cloudId?: string; siteId?: string | null } = {}) =>
            Object.fromEntries(
                await titlesOf(rooms, { cloudId: 'c1', me: 'me', siteId: 's1', ...scope }, repositories)
            ),
    };
};

const relay = { cloudId: RELAY_CLOUD_ID };

describe('createRoomTitles', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it("titles a 1:1 with the other person's name in the room's own place", async () => {
        const { titles, asked } = world({ profiles: { 's2@u2': { nick: ' Mina ' }, 's1@u2': { nick: 'Elsewhere' } } });
        expect(await titles([dm({ sid: 's2' })])).toEqual({ d2: 'Mina' });
        expect(asked).toEqual(['profile s2@u2']);
    });

    it('falls back to the name in the cloud when the person has none in the place', async () => {
        const { titles, asked } = world({ users: { u2: { nick: 'Rabbit', name: 'Mina Kim' } } });
        expect(await titles([dm()])).toEqual({ d2: 'Rabbit' });
        expect(asked).toEqual(['profile s1@u2', 'roster d2']);
    });

    it('takes no id and no name the server generated for a name', async () => {
        const { titles } = world({
            profiles: { 's1@u2': { nick: 'u2' }, 's1@u3': { nick: '1f0c7f0e-5f1a-4a37-9f5e-0b8f1f7f7a11' } },
            users: { u2: { nick: '***0101', name: 'Mina' }, u3: { name: 'user_42' } },
        });
        expect(await titles([dm(), dm({ id: 'd3', memberIds: ['u3', 'me'] })])).toEqual({ d2: 'Mina' });
    });

    it('titles a relay 1:1 with the name I gave it, then the profile in the relay place, never the account name', async () => {
        const { titles } = world({
            profiles: { 's1@u2': { nick: 'Mina' }, 's1@u3': { nick: 'Jun' }, 's9@u4': { nick: 'Other place' } },
            users: { u4: { name: 'Account name' } },
        });
        const rooms = [
            dm({ $join: { userId: 'me', nick: 'My sister' } }),
            dm({ id: 'd3', memberIds: ['me', 'u3'], sid: 's9', $join: { userId: 'me', nick: 'me' } }),
            dm({ id: 'd4', memberIds: ['me', 'u4'], sid: 's9' }),
        ];
        expect(await titles(rooms, relay)).toEqual({ d2: 'My sister', d3: 'Jun' });
    });

    it('asks for no name of a room whose title is the name I gave it', async () => {
        const { titles, asked } = world({ profiles: { 's1@u2': { nick: 'Mina' } } });
        const given = { $join: { userId: 'me', nick: 'My sister' } };
        expect(await titles([dm(given)], relay)).toEqual({ d2: 'My sister' });
        expect(asked).toEqual([]);
    });

    it('keeps the name I gave a room out of the title of a cloud 1:1, as the phone does', async () => {
        const { titles } = world({ profiles: { 's1@u2': { nick: 'Mina' } } });
        expect(await titles([dm({ $join: { userId: 'me', nick: 'My sister' } })])).toEqual({ d2: 'Mina' });
    });

    it('titles my own room with the name I gave it, else my name in the place', async () => {
        const { titles } = world({ profiles: { 's1@me': { nick: 'Raine' } } });
        const self = dm({ id: 'self', stereo: 'self', memberIds: ['me'], sid: '@account' });
        expect(await titles([self])).toEqual({ self: 'Raine' });
        expect(await titles([{ ...self, $join: { userId: 'me', nick: 'Notes' } }])).toEqual({ self: 'Notes' });
    });

    it('asks for no name of a group room, nor of a 1:1 with nobody else in it', async () => {
        const { titles, asked } = world();
        const rooms = [dm({ id: 'g1', stereo: 'public', name: 'General' }), dm({ memberIds: ['me'] })];
        expect(await titles(rooms)).toEqual({});
        expect(asked).toEqual([]);
    });

    it('asks once while a name is fresh, then refreshes it without waiting for the answer', async () => {
        jest.useFakeTimers();
        const { titles, asked, server, hold } = world({ profiles: { 's1@u2': { nick: 'Mina' } } });
        await titles([dm()]);
        await titles([dm()]);
        expect(asked).toHaveLength(1);

        server.profiles['s1@u2'] = { nick: 'Mina K' };
        jest.advanceTimersByTime(NAME_FRESH_MS);
        const release = hold();
        expect(await titles([dm()])).toEqual({ d2: 'Mina' });
        expect(asked).toHaveLength(2);
        release();
        await jest.advanceTimersByTimeAsync(0);
        expect(await titles([dm()])).toEqual({ d2: 'Mina K' });
        expect(asked).toHaveLength(2);
    });

    it('asks again for a name it did not get, no sooner than the retry time', async () => {
        jest.useFakeTimers();
        const { titles, asked, server } = world();
        expect(await titles([dm()])).toEqual({});
        await titles([dm()]);
        expect(asked).toEqual(['profile s1@u2', 'roster d2']);

        server.profiles['s1@u2'] = { nick: 'Mina' };
        jest.advanceTimersByTime(NAME_RETRY_MS);
        expect(await titles([dm()])).toEqual({ d2: 'Mina' });
    });

    it('answers after the wait with the names it has, and gives the late ones next time', async () => {
        jest.useFakeTimers();
        const { titles, hold, cache } = world({ profiles: { 's1@u3': { nick: 'Jun' } } });
        cache.profiles['s1@u2'] = { nick: 'Mina' };
        const rooms = [dm(), dm({ id: 'd3', memberIds: ['me', 'u3'] })];
        const release = hold();
        const first = titles(rooms);
        await jest.advanceTimersByTimeAsync(NAME_WAIT_MS);
        expect(await first).toEqual({ d2: 'Mina' });
        release();
        await jest.advanceTimersByTimeAsync(0);
        expect(await titles(rooms)).toEqual({ d2: 'Mina', d3: 'Jun' });
    });

    it('holds a second list back for the names the first one is loading, and asks once', async () => {
        const { titles, asked, hold } = world({ profiles: { 's1@u2': { nick: 'Mina' } } });
        const release = hold();
        const lists = [titles([dm()]), titles([dm()])];
        await new Promise(resolve => setImmediate(resolve));
        release();
        expect(await Promise.all(lists)).toEqual([{ d2: 'Mina' }, { d2: 'Mina' }]);
        expect(asked).toEqual(['profile s1@u2']);
    });

    it('waits for one load once, however many lists are read while it runs', async () => {
        jest.useFakeTimers();
        const { titles, hold } = world({ profiles: { 's1@u2': { nick: 'Mina' } } });
        hold();
        const first = titles([dm()]);
        await jest.advanceTimersByTimeAsync(NAME_WAIT_MS);
        expect(await first).toEqual({});
        let second: unknown;
        void titles([dm()]).then(result => (second = result));
        await jest.advanceTimersByTimeAsync(0);
        expect(second).toEqual({});
    });

    it('takes a name that lands between its first look and its wait', async () => {
        const { titles, cache, asked } = world({ profiles: { 's1@u2': { nick: 'Mina' } } });
        await titles([dm()]);
        const known = cache.profiles;
        cache.profiles = {};
        const list = titles([dm()]);
        cache.profiles = known;
        expect(await list).toEqual({ d2: 'Mina' });
        expect(asked).toHaveLength(1);
    });

    it('loads the names of many rooms a few at a time', async () => {
        const profiles = Object.fromEntries(
            Array.from({ length: 30 }, (_, n) => [`s1@p${n}`, { nick: `Person ${n}` }])
        );
        const { titles, most } = world({ profiles });
        const rooms = Array.from({ length: 30 }, (_, n) => dm({ id: `d${n}`, memberIds: ['me', `p${n}`] }));
        expect(Object.keys(await titles(rooms))).toHaveLength(30);
        expect(most()).toBeLessThanOrEqual(4);
    });
});
