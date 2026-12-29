import { RELAY_CLOUD_ID, runtime, type PutPort } from '@chatic/runtime';

import { runtimeBackend } from './runtimeBackend';
import type { RuntimeChat, RuntimeChannel, RuntimeImageChat, RuntimeLastChat, RuntimeSurface } from './runtimeBackend';
import type { AgentCoverageGap, AgentImage, AgentImagesRequest } from './backend';

const chat = (overrides: Partial<RuntimeChat> = {}): RuntimeChat => ({
    id: 'r1:5',
    channelId: 'r1',
    chatNo: 5,
    ownerId: 'u2',
    owner$: { name: 'Mina' },
    content: 'hi',
    createdAtMs: 500,
    ...overrides,
});

const channel = (overrides: Partial<RuntimeChannel> = {}): RuntimeChannel => ({
    id: 'r1',
    name: 'General',
    stereo: 'room',
    memberIds: ['u1', 'u2'],
    chatNo: 5,
    unreadCount: 2,
    ...overrides,
});

type ServerContext = ReturnType<RuntimeSurface['session']['getActiveServerContext']>;

interface World {
    chats?: RuntimeChat[];
    channels?: RuntimeChannel[];
    server?: ServerContext;
    joins?: Array<{ userId: string; stereo?: string }>;
    profiles?: Record<string, { nick: string }>;
}

const build = (options: World = {}) => {
    const calls = {
        sent: [] as unknown[],
        reactions: [] as unknown[],
        refreshed: [] as unknown[],
        cids: [] as string[],
        rosters: [] as unknown[],
        profiles: [] as string[],
    };
    let observer: ((result: RuntimeLastChat[]) => void) | undefined;
    let unobserved = 0;
    let roster: Array<{ id: string; name?: string; nick?: string }> = [];
    let cacheRead = async (id: string): Promise<RuntimeChat | null> =>
        (options.chats ?? []).find(item => item.id === id) ?? null;
    const repositories = {
        chat: {
            cacheRead: (id: string) => cacheRead(id),
            cacheReadList: async () => ({
                list: options.chats ?? [chat(), chat({ id: 'r1:4', chatNo: 4, content: 'other' })],
            }),
            refreshList: async (query: unknown) => {
                calls.refreshed.push(query);
                return { fetchedCount: 0, latestNo: 0 };
            },
            setReaction: async (payload: unknown) => {
                calls.reactions.push(payload);
            },
            observeLastList: (_ids: string[], callback: (result: RuntimeLastChat[]) => void) => {
                observer = callback;
                return () => {
                    unobserved += 1;
                };
            },
        },
        channel: { fetchList: async () => ({ list: options.channels ?? [channel()] }) },
        user: {
            refreshList: async (query: unknown) => {
                calls.rosters.push(query);
                roster = [
                    { id: 'u1', name: 'Me' },
                    { id: 'u2', nick: 'Mina' },
                ];
            },
            cacheRead: async (id: string) => roster.find(item => item.id === id) ?? null,
            cacheReadList: async () => ({ list: roster }),
        },
        profile: {
            cacheRead: async (id: string) => (calls.profiles.includes(id) ? (options.profiles?.[id] ?? null) : null),
            refreshItem: async (id: string) => {
                calls.profiles.push(id);
            },
        },
        join: { cacheReadList: async () => ({ list: calls.rosters.length > 0 ? (options.joins ?? []) : [] }) },
    };
    const surface: RuntimeSurface = {
        session: {
            getActiveServerContext: () => options.server ?? { kind: 'cloud', cloudId: 'c1', siteId: 's1' },
            getIdentityContext: () => ({ userId: 'u1' }),
        },
        data: {
            getCloudRepositories: cid => {
                calls.cids.push(cid);
                return repositories;
            },
            sendChatInCloud: async (cid, payload) => {
                calls.cids.push(cid);
                calls.sent.push(payload);
                return chat({ id: 'r1:6', chatNo: 6, ownerId: 'u1', content: payload.content });
            },
        },
    };
    return {
        backend: runtimeBackend(surface),
        calls,
        emit: (r: RuntimeLastChat[]) => observer?.(r),
        unobserved: () => unobserved,
        setCacheRead: (next: typeof cacheRead) => {
            cacheRead = next;
        },
    };
};

describe('runtimeBackend', () => {
    it('addresses the relay by the runtime relay slot, not the word relay', async () => {
        const { backend, calls } = build({ server: { kind: 'relay', siteId: null } });
        expect(backend.cloud().id).toBe(RELAY_CLOUD_ID);
        await backend.rooms();
        await backend.send('r1', 'hello', {});
        expect(calls.cids).toEqual([RELAY_CLOUD_ID, RELAY_CLOUD_ID]);
    });

    it('stays assignable from the real runtime facade', () => {
        const surface: RuntimeSurface = runtime;
        expect(typeof runtimeBackend(surface).cloud).toBe('function');
    });

    it('lists rooms through the channel repository of the active cloud', async () => {
        const { backend, calls } = build();
        expect(backend.cloud()).toEqual({ id: 'c1', me: 'u1' });
        expect(await backend.rooms()).toEqual([
            { id: 'r1', title: 'General', stereo: 'room', memberIds: ['u1', 'u2'], chatNo: 5, unread: 2 },
        ]);
        expect(calls.cids).toContain('c1');
    });

    it("titles a 1:1 with the other person's name and leaves a group's own name", async () => {
        const { backend } = build({
            channels: [channel(), channel({ id: 'd2', name: '', stereo: 'dm', sid: 's1' })],
            profiles: { 's1@u2': { nick: 'Mina' } },
        });
        expect((await backend.rooms()).map(room => [room.id, room.title])).toEqual([
            ['r1', 'General'],
            ['d2', 'Mina'],
        ]);
    });

    it('gives a 1:1 nobody named the name of the room, or none', async () => {
        const direct = { stereo: 'dm', memberIds: ['u1', 'u9'] };
        const { backend } = build({
            channels: [
                channel({ id: 'd8', name: 'Old name', ...direct }),
                channel({ id: 'd9', name: null, ...direct }),
            ],
        });
        expect((await backend.rooms()).map(room => room.title)).toEqual(['Old name', '']);
    });

    it('asks for no names to follow the rooms or to list the members of one', async () => {
        const { backend, calls } = build({ channels: [channel({ id: 'd2', name: '', stereo: 'dm', sid: 's1' })] });
        const stop = backend.subscribe(() => undefined);
        await new Promise(resolve => setTimeout(resolve, 0));
        await backend.members('d2');
        stop();
        expect(calls.profiles).toEqual([]);
    });

    it('reads messages from the chat repository cache after a refresh', async () => {
        const { backend, calls } = build();
        const messages = await backend.messages('r1', { limit: 10 });
        expect(calls.refreshed).toHaveLength(1);
        expect(messages.map(message => message.id)).toEqual(['r1:4', 'r1:5']);
        expect(messages[1]).toEqual(expect.objectContaining({ ownerName: 'Mina', content: 'hi', createdAt: 500 }));
    });

    it('leaves a message that is still being sent, or was left unsent, out of reads and searches', async () => {
        const { backend } = build({ chats: [chat(), chat({ id: 'optimistic-chat-images-1', chatNo: 0 })] });
        expect((await backend.messages('r1', { limit: 10 })).map(message => message.id)).toEqual(['r1:5']);
        const { hits } = await backend.search({ channelId: 'r1', keyword: 'hi', limit: 10 });
        expect(hits.map(hit => hit.message.id)).toEqual(['r1:5']);
    });

    it('sends through sendChatInCloud with parent and mention', async () => {
        const { backend, calls } = build();
        const sent = await backend.send('r1', '[AI] yo', { parentId: 'r1:2', mentionUserIds: ['u2'] });
        expect(calls.sent).toEqual([
            { channelId: 'r1', content: '[AI] yo', parentId: 'r1:2', mention: { userIds: ['u2'] } },
        ]);
        expect(sent.id).toBe('r1:6');
    });

    it('sets and removes reactions through the chat repository', async () => {
        const { backend, calls } = build();
        await backend.react('r1', 'r1:5', '👍', true);
        await backend.react('r1', 'r1:5', '👍', false);
        expect(calls.reactions).toEqual([
            { chatId: 'r1:5', emoji: '👍', action: 'on' },
            { chatId: 'r1:5', emoji: '👍', action: 'off' },
        ]);
    });

    it('searches the local cache only and says so', async () => {
        const { backend } = build();
        const result = await backend.search({ channelId: 'r1', keyword: 'hi', limit: 5 });
        expect(result.hits.map(hit => hit.message.id)).toEqual(['r1:5']);
        expect(result.hits[0].source).toBe('local');
        expect(result.localOnly).toBe(true);
        expect(result.relayError).toBeUndefined();
    });

    it('names members from the refreshed room roster', async () => {
        const { backend, calls } = build();
        expect(await backend.members('r1')).toEqual([
            { userId: 'u1', name: 'Me', role: 'member', left: false },
            { userId: 'u2', name: 'Mina', role: 'member', left: false },
        ]);
        expect(calls.rosters).toEqual([{ channelId: 'r1' }]);
    });

    it('says who owns a group room, by the roles that came with the roster', async () => {
        const roles = async (options: World): Promise<string[]> =>
            (await build(options).backend.members('r1')).map(member => member.role);
        const joins = [{ userId: 'u1' }, { userId: 'u2', stereo: 'owner' }];
        expect(await roles({ joins })).toEqual(['member', 'owner']);
        expect(await roles({ channels: [channel({ ownerId: 'u1' })] })).toEqual(['owner', 'member']);
        expect(await roles({ channels: [channel({ stereo: 'dm', ownerId: 'u1' })], joins })).toEqual([
            'member',
            'member',
        ]);
    });

    it('lists the members of a relay room that has no place', async () => {
        const { backend } = build({ server: { kind: 'relay', siteId: null } });
        expect((await backend.members('r1')).map(member => member.name)).toEqual(['Me', 'Mina']);
    });

    it('answers no members for a room it does not list, without asking for a roster', async () => {
        const { backend, calls } = build();
        expect(await backend.members('elsewhere')).toEqual([]);
        expect(calls.rosters).toEqual([]);
    });

    it('emits only new messages from others after the first observation', async () => {
        const { backend, emit, unobserved } = build();
        const seen: string[] = [];
        const stop = backend.subscribe(incoming => seen.push(incoming.message.id));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 6, chat: chat({ id: 'r1:6', chatNo: 6 }) }]);
        emit([{ channelId: 'r1', lastNo: 7, chat: chat({ id: 'r1:7', chatNo: 7, ownerId: 'u1' }) }]);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(seen).toEqual(['r1:6']);
        stop();
        expect(unobserved()).toBe(1);
    });

    it('delivers every message that arrived between two updates, in order, not only the newest', async () => {
        const between = [
            chat({ id: 'r1:6', chatNo: 6, content: 'one' }),
            chat({ id: 'r1:7', chatNo: 7, ownerId: 'u1', content: 'mine' }),
            chat({ id: 'r1:8', chatNo: 8, ownerId: 'u3', content: 'two' }),
        ];
        const { backend, emit, calls } = build({ chats: between });
        const seen: string[] = [];
        backend.subscribe(incoming => seen.push(incoming.message.id));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 9, chat: chat({ id: 'r1:9', chatNo: 9, content: 'three' }) }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual(['r1:6', 'r1:8', 'r1:9']);
        expect(calls.refreshed).toEqual([]);
    });

    it('asks the server once when the cache is missing messages of the gap', async () => {
        const { backend, emit, calls } = build({ chats: [chat({ id: 'r1:7', chatNo: 7 })] });
        const seen: string[] = [];
        backend.subscribe(incoming => seen.push(incoming.message.id));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 9, chat: chat({ id: 'r1:9', chatNo: 9 }) }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(calls.refreshed).toEqual([{ channelId: 'r1', limit: 4, cursorNo: 10 }]);
        expect(seen).toEqual(['r1:7', 'r1:9']);
    });

    it('says null for the parent of a message that is not a reply, and names the thread root of one that is', async () => {
        const reply = chat({ id: 'r1:7', chatNo: 7, parentId: '3' });
        const { backend, emit } = build({ chats: [chat({ id: 'r1:6', chatNo: 6 }), reply] });
        const parents: Array<[string, string | null]> = [];
        backend.subscribe(incoming => parents.push([incoming.message.id, incoming.message.parentId]));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 7, chat: chat({ id: 'r1:6', chatNo: 6 }) }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(parents).toEqual([
            ['r1:6', null],
            ['r1:7', '3'],
        ]);
    });

    it('delivers my own messages, marked, only to a subscriber that asks for them', async () => {
        const mine = chat({ id: 'r1:6', chatNo: 6, ownerId: 'u1' });
        const theirs = chat({ id: 'r1:7', chatNo: 7 });
        const { backend, emit } = build({ chats: [mine, theirs] });
        const plain: string[] = [];
        const withOwn: Array<[string, boolean]> = [];
        backend.subscribe(incoming => plain.push(incoming.message.id));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 7, chat: theirs }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        backend.subscribe(incoming => withOwn.push([incoming.message.id, incoming.isOwn === true]), {
            includeOwn: true,
        });
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 7, chat: theirs }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(plain).toEqual(['r1:7']);
        expect(withOwn).toEqual([
            ['r1:6', true],
            ['r1:7', false],
        ]);
    });

    it('marks a reply to my message', async () => {
        const mine = chat({ id: 'r1:3', chatNo: 3, ownerId: 'u1' });
        const { backend, emit } = build({ chats: [mine] });
        const replies: boolean[] = [];
        backend.subscribe(incoming => replies.push(incoming.repliesToMe));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 6, chat: chat({ id: 'r1:6', chatNo: 6, parentId: 'r1:3' }) }]);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(replies).toEqual([true]);
    });

    it('delivers a thread reply although the newest feed message did not change', async () => {
        const mine = chat({ id: 'r1:5', chatNo: 5, ownerId: 'u1' });
        const reply = chat({ id: 'r1:6', chatNo: 6, parentId: '5' });
        const { backend, emit } = build({ chats: [mine, reply] });
        const seen: Array<[string, boolean]> = [];
        backend.subscribe(incoming => seen.push([incoming.message.id, incoming.repliesToMe]));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: mine }]);
        emit([{ channelId: 'r1', lastNo: 6, chat: mine }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual([['r1:6', true]]);
    });

    it('does not deliver an earlier message again when only a reply or a reaction arrived', async () => {
        const theirs = chat();
        const reaction = chat({ id: 'r1:6', chatNo: 6, subType: 'reaction' });
        const system = chat({ id: 'r1:7', chatNo: 7, stereo: 'system' });
        const { backend, emit } = build({ chats: [theirs, reaction, system] });
        const seen: string[] = [];
        backend.subscribe(incoming => seen.push(incoming.message.id));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: theirs }]);
        emit([{ channelId: 'r1', lastNo: 7, chat: theirs }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual([]);
    });

    it('delivers a message once, as it was when its number arrived: a later edit that adds a mention is not delivered', async () => {
        const first = chat({ id: 'r1:6', chatNo: 6 });
        const edited = chat({ id: 'r1:6', chatNo: 6, content: 'now with @me', mention$: { userIds: ['u1'] } });
        const notice = chat({ id: 'r1:7', chatNo: 7, subType: 'edit' });
        const world = { chats: [first] };
        const { backend, emit } = build(world);
        const seen: Array<[string, boolean | undefined]> = [];
        backend.subscribe(incoming => seen.push([incoming.message.id, incoming.mentionsMe]));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 6, chat: first }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        world.chats.splice(0, 1, edited, notice);
        emit([{ channelId: 'r1', lastNo: 6, chat: edited }]);
        emit([{ channelId: 'r1', lastNo: 7, chat: edited }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual([['r1:6', false]]);
    });

    it('knows my message and a reply to it by the id I have in that room', async () => {
        const mine = chat({ id: 'r1:5', chatNo: 5, ownerId: 'u9', owner$: { id: 'u9' } });
        const reply = chat({ id: 'r1:6', chatNo: 6, parentId: '5' });
        const own = chat({ id: 'r1:7', chatNo: 7, ownerId: 'u9', owner$: { id: 'u9' } });
        const { backend, emit } = build({
            chats: [mine, reply, own],
            channels: [channel({ $join: { userId: 'u9' } })],
        });
        const seen: Array<[string, boolean]> = [];
        backend.subscribe(incoming => seen.push([incoming.message.id, incoming.repliesToMe]));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 7, chat: own }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual([['r1:6', true]]);
    });

    it('knows a mention of me, and my own message, by the id I have in that room', async () => {
        const named = { userIds: ['u9'], all: false };
        const theirs = chat({ id: 'r1:6', chatNo: 6, mention$: named });
        const own = chat({ id: 'r1:7', chatNo: 7, ownerId: 'u9', owner$: { id: 'u9' }, mention$: named });
        const other = chat({ id: 'r1:8', chatNo: 8, mention$: { userIds: ['u5'], all: false } });
        const { backend, emit } = build({
            chats: [theirs, own, other],
            channels: [channel({ $join: { userId: 'u9' } })],
        });
        const seen: Array<[string, boolean, boolean]> = [];
        backend.subscribe(
            incoming => seen.push([incoming.message.id, incoming.mentionsMe === true, incoming.isOwn === true]),
            { includeOwn: true }
        );
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 8, chat: other }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual([
            ['r1:6', true, false],
            ['r1:7', true, true],
            ['r1:8', false, false],
        ]);
    });

    it('does not report the history that fills an empty cache after the start', async () => {
        const history = [chat({ id: 'r1:4', chatNo: 4 }), chat()];
        const { backend, emit } = build({ chats: history });
        const seen: string[] = [];
        backend.subscribe(incoming => seen.push(incoming.message.id));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 0, chat: null }]);
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual([]);
    });

    it('delivers a reply even when its parent cannot be read', async () => {
        const { backend, emit, setCacheRead } = build();
        setCacheRead(() => Promise.reject(new Error('cache down')));
        const seen: Array<[string, boolean]> = [];
        backend.subscribe(incoming => seen.push([incoming.message.id, incoming.repliesToMe]));
        await new Promise(resolve => setTimeout(resolve, 0));
        emit([{ channelId: 'r1', lastNo: 5, chat: chat() }]);
        emit([{ channelId: 'r1', lastNo: 6, chat: chat({ id: 'r1:6', chatNo: 6, parentId: 'r1:3' }) }]);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect(seen).toEqual([['r1:6', false]]);
    });

    it('retries the room list after a failure and stops retrying on unsubscribe', async () => {
        jest.useFakeTimers();
        let fetches = 0;
        const failing = runtimeBackend({
            session: {
                getActiveServerContext: () => ({ kind: 'relay', siteId: null }),
                getIdentityContext: () => ({ userId: 'u1' }),
            },
            data: {
                getCloudRepositories: () => ({
                    chat: { observeLastList: () => () => undefined } as never,
                    channel: {
                        fetchList: () => {
                            fetches += 1;
                            return fetches === 1 ? Promise.reject(new Error('offline')) : Promise.resolve({ list: [] });
                        },
                    },
                    user: {} as never,
                    profile: {} as never,
                    join: {} as never,
                }),
                sendChatInCloud: () => Promise.reject(new Error('unused')),
            },
        });
        const stop = failing.subscribe(() => undefined);
        await jest.advanceTimersByTimeAsync(0);
        expect(fetches).toBe(1);
        await jest.advanceTimersByTimeAsync(5000);
        expect(fetches).toBe(2);
        stop();
        await jest.advanceTimersByTimeAsync(20000);
        expect(fetches).toBe(2);
        jest.useRealTimers();
    });

    it('lists rooms from the channel sync the app uses, continuing from the last sync, and falls back to pages', async () => {
        const synced: number[] = [];
        let fail = false;
        const fetched: unknown[] = [];
        const surface: RuntimeSurface = {
            session: {
                getActiveServerContext: () => ({ kind: 'cloud', cloudId: 'c1', siteId: 's1' }),
                getIdentityContext: () => ({ userId: 'u1' }),
            },
            data: {
                getCloudRepositories: () => ({
                    chat: {} as never,
                    channel: {
                        fetchList: async (query: unknown) => {
                            fetched.push(query);
                            return { list: [channel({ id: 'paged' })], total: 1 };
                        },
                        syncChannels: async (since: number) => {
                            synced.push(since);
                            if (fail) throw new Error('offline');
                            return { syncedAt: 1000 + synced.length };
                        },
                        cacheReadList: async () => ({
                            list: [
                                channel({ id: 'r1' }),
                                channel({ id: 'r2', name: 'Ops' }),
                                channel({ id: 'U:1', stereo: 'self' }),
                            ],
                        }),
                    },
                    user: { cacheRead: async () => null } as never,
                    profile: { cacheRead: async () => null, refreshItem: async () => undefined },
                    join: {} as never,
                }),
                sendChatInCloud: () => Promise.reject(new Error('unused')),
            },
        };
        const backend = runtimeBackend(surface);
        expect((await backend.rooms()).map(room => room.id)).toEqual(['r1', 'r2', 'U:1']);
        await backend.rooms();
        expect(synced).toEqual([0, 1001]);
        expect(fetched).toEqual([]);
        fail = true;
        expect((await backend.rooms()).map(room => room.id)).toEqual(['paged']);
    });

    it('walks every page of the room list instead of stopping at the server default', async () => {
        const all = Array.from({ length: 230 }, (_, index) => channel({ id: `r${index}`, name: `Room ${index}` }));
        const pages: unknown[] = [];
        const surface: RuntimeSurface = {
            session: {
                getActiveServerContext: () => ({ kind: 'cloud', cloudId: 'c1', siteId: 's1' }),
                getIdentityContext: () => ({ userId: 'u1' }),
            },
            data: {
                getCloudRepositories: () => ({
                    chat: {} as never,
                    channel: {
                        fetchList: async (query: { page?: number; limit?: number }) => {
                            pages.push(query);
                            const page = query.page ?? 0;
                            const limit = query.limit ?? 5;
                            return { list: all.slice(page * limit, (page + 1) * limit), total: all.length };
                        },
                    },
                    user: {} as never,
                    profile: {} as never,
                    join: {} as never,
                }),
                sendChatInCloud: () => Promise.reject(new Error('unused')),
            },
        };
        const rooms = await runtimeBackend(surface).rooms();
        expect(rooms).toHaveLength(230);
        expect(pages).toEqual([
            { page: 0, limit: 100 },
            { page: 1, limit: 100 },
            { page: 2, limit: 100 },
        ]);
    });

    it('registers a chat sync target per watched room and picks up rooms joined later', async () => {
        jest.useFakeTimers();
        let list = [channel({ id: 'r1' })];
        const registered: string[] = [];
        const released: string[] = [];
        const watched: string[][] = [];
        const backend = runtimeBackend({
            sync: {
                registerSyncTarget: target => {
                    registered.push(target.id);
                    return () => released.push(target.id);
                },
            },
            session: {
                getActiveServerContext: () => ({ kind: 'cloud', cloudId: 'c1', siteId: 's1' }),
                getIdentityContext: () => ({ userId: 'u1' }),
            },
            data: {
                getCloudRepositories: () => ({
                    chat: {
                        observeLastList: (ids: string[]) => {
                            watched.push(ids);
                            return () => undefined;
                        },
                    } as never,
                    channel: { fetchList: async () => ({ list, total: list.length }) },
                    user: {} as never,
                    profile: {} as never,
                    join: {} as never,
                }),
                sendChatInCloud: () => Promise.reject(new Error('unused')),
            },
        });
        const stop = backend.subscribe(() => undefined);
        await jest.advanceTimersByTimeAsync(0);
        expect(registered).toEqual(['r1']);
        await jest.advanceTimersByTimeAsync(60_000);
        expect(watched).toEqual([['r1']]);
        list = [channel({ id: 'r1' }), channel({ id: 'r2' })];
        await jest.advanceTimersByTimeAsync(60_000);
        expect(watched).toEqual([['r1'], ['r1', 'r2']]);
        expect(released).toEqual(['r1']);
        expect(registered).toEqual(['r1', 'r1', 'r2']);
        stop();
        expect(released).toEqual(['r1', 'r1', 'r2']);
        jest.useRealTimers();
    });
});

describe('runtimeBackend sending images', () => {
    type Chat = RuntimeImageChat;
    const image = (name: string, width = 0, height = 0): AgentImage => ({
        file: new File([name], name, { type: 'image/png' }),
        width,
        height,
    });
    const tickets: Chat['startUploads'] = async ({ list }) => ({
        list: list.map((_, index) => ({
            upload: { id: `up${index}`, status: 'pending' as const },
            transfer: {
                kind: 'presigned-put' as const,
                method: 'PUT' as const,
                url: `https://storage.test/up${index}`,
                headers: {},
                maxBytes: 100,
            },
        })),
    });
    const setup = (overrides: Partial<Chat> = {}, put?: PutPort) => {
        const rows = new Map<string, Parameters<Chat['createPendingImageChat']>[0]>();
        const starts: Array<Parameters<Chat['startUploads']>[0]> = [];
        const holds: string[] = [];
        const imageChat: Chat = {
            createPendingImageChat: async input => {
                rows.set('pending1', input);
                return 'pending1';
            },
            startUploads: async input => {
                starts.push(input);
                return tickets(input);
            },
            completeUploads: async ({ list }) => ({
                list: list.map(item => ({ id: item.id, status: item.failure ? 'failed' : 'stored' })),
            }),
            sendPendingImageChat: async (id, { uploadIds }) => {
                const row = rows.get(id);
                rows.delete(id);
                return chat({
                    id: 'r1:6',
                    chatNo: 6,
                    content: `${row?.content ?? ''}|${uploadIds.join(',')}`,
                    parentId: row?.parentId,
                    mention$: row?.mention,
                });
            },
            cacheDelete: async id => void rows.delete(id),
            ...overrides,
        };
        const surface: RuntimeSurface = {
            session: {
                getActiveServerContext: () => ({ kind: 'cloud', cloudId: 'c2', siteId: 's1' }),
                getIdentityContext: () => ({ userId: 'u1' }),
            },
            data: {
                getCloudRepositories: () => {
                    throw new Error('not used');
                },
                sendChatInCloud: async () => chat(),
            },
        };
        const backend = runtimeBackend(surface, {
            put: put ?? (async () => ({ kind: 'responded', httpStatus: 200 })),
            hold: (cid, work) => {
                holds.push(cid);
                return work(imageChat);
            },
        });
        const send = (images: AgentImage[], extra: Partial<AgentImagesRequest> = {}) => {
            if (!backend.sendImages) throw new Error('no sendImages');
            return backend.sendImages({ cloudId: 'c1', channelId: 'r1', images, ...extra });
        };
        return { send, rows, starts, holds };
    };

    it('has no sendImages without a way to upload', () => {
        expect(runtimeBackend(runtime).sendImages).toBeUndefined();
        expect(runtimeBackend(runtime, { put: jest.fn() }).sendImages).toBeDefined();
    });

    it('sends text, parent and mention with the stored images, in order, to the cloud it was asked for', async () => {
        const { send, rows, holds, starts } = setup();
        const sending = send([image('a.png', 4, 3), image('b.png')], {
            text: 'look',
            parentId: 'r1:2',
            mentionUserIds: ['u2'],
        });
        await expect(sending).resolves.toMatchObject({
            failedIndexes: [],
            message: { id: 'r1:6', content: 'look|up0,up1', parentId: 'r1:2', mention: { userIds: ['u2'] } },
        });
        expect(holds).toEqual(['c1']);
        expect(starts[0].list).toEqual([
            { name: 'a.png', contentType: 'image/png', contentSize: 5, width: 4, height: 3 },
            { name: 'b.png', contentType: 'image/png', contentSize: 5 },
        ]);
        expect(rows.size).toBe(0);
    });

    it('reports the images that were not stored and sends the rest', async () => {
        const { send } = setup({}, async (_target, file) => ({
            kind: 'responded',
            httpStatus: file.name === 'b.png' ? 415 : 200,
        }));
        await expect(send([image('a.png'), image('b.png'), image('c.png')])).resolves.toMatchObject({
            failedIndexes: [1],
            message: { content: '|up0,up2' },
        });
    });

    const refused = async () => {
        throw new Error('https://storage.test/secret');
    };

    const rejecting: PutPort = async () => ({ kind: 'responded', httpStatus: 415 });

    it.each<{ code: string; when: string; overrides?: Partial<Chat>; put?: PutPort }>([
        { code: 'upload_failed', when: 'nothing is stored', put: rejecting },
        { code: 'upload_failed', when: 'the upload cannot start', overrides: { startUploads: refused } },
        { code: 'upload_failed', when: 'the upload cannot complete', overrides: { completeUploads: refused } },
        {
            code: 'upload_failed',
            when: 'the pending row cannot be written',
            overrides: { createPendingImageChat: refused },
        },
        { code: 'send_unknown', when: 'the send itself fails', overrides: { sendPendingImageChat: refused } },
    ])('answers $code when $when, and leaves no pending row', async ({ code, overrides, put }) => {
        const { send, rows } = setup(overrides, put);
        const error = await send([image('a.png')]).catch((raw: unknown) => raw);
        expect(error).toMatchObject({ code });
        expect((error as Error).message).not.toContain('storage.test');
        expect(rows.size).toBe(0);
    });
});

describe('runtimeBackend on pages the server cuts short', () => {
    const numbers = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

    const cutRoom = (options: {
        cached: number[];
        head: number;
        rowsPerPage: number;
        absent?: number[];
        failAfterRequests?: number;
        stallAt?: number;
        cacheFails?: boolean;
    }) => {
        const held = new Set(options.cached);
        const requests: Array<[number | undefined, number]> = [];
        let observer: ((result: RuntimeLastChat[]) => void) | undefined;
        const row = (chatNo: number) => chat({ id: `r1:${chatNo}`, chatNo });
        const cachedBelow = (limit: number, cursorNo: number) => ({
            list: [...held]
                .filter(no => no < cursorNo)
                .sort((x, y) => x - y)
                .slice(-limit)
                .map(row),
        });
        const repositories = {
            chat: {
                cacheRead: async () => null,
                cacheReadList: async ({ limit = 50, cursorNo = Infinity }: { limit?: number; cursorNo?: number }) => {
                    if (options.cacheFails) throw new Error('cache closed');
                    return cachedBelow(limit, cursorNo);
                },
                refreshList: async ({ limit = 20, cursorNo }: { limit?: number; cursorNo?: number }) => {
                    requests.push([cursorNo, limit]);
                    if (requests.length > (options.failAfterRequests ?? Infinity)) throw new Error('offline');
                    if (cursorNo !== undefined && cursorNo === options.stallAt) {
                        return { fetchedCount: 0, latestNo: 0, cursorNo };
                    }
                    const top = Math.min(cursorNo ?? options.head + 1, options.head + 1);
                    const counted = numbers(Math.max(1, top - limit), top - 1).reverse();
                    const alive = counted.filter(no => !options.absent?.includes(no));
                    const list = alive.slice(0, options.rowsPerPage);
                    const isCut = list.length < alive.length;
                    const oldest = (isCut ? list[list.length - 1] : counted[counted.length - 1]) ?? 0;
                    list.forEach(no => held.add(no));
                    return {
                        fetchedCount: list.length,
                        latestNo: list[0] ?? 0,
                        cursorNo: oldest <= 1 ? 0 : oldest,
                        limit: isCut ? list[0] - oldest + 1 : limit,
                    };
                },
                setReaction: async () => undefined,
                observeLastList: (_ids: string[], callback: (result: RuntimeLastChat[]) => void) => {
                    observer = callback;
                    return () => undefined;
                },
            },
            channel: { fetchList: async () => ({ list: [channel({ chatNo: 0 })] }) },
            user: {
                refreshList: async () => undefined,
                cacheRead: async () => null,
                cacheReadList: async () => ({ list: [] }),
            },
            profile: { cacheRead: async () => null, refreshItem: async () => undefined },
            join: { cacheReadList: async () => ({ list: [] }) },
        };
        const backend = runtimeBackend({
            session: {
                getActiveServerContext: () => ({ kind: 'cloud', cloudId: 'c1', siteId: 's1' }),
                getIdentityContext: () => ({ userId: 'u1' }),
            },
            data: {
                getCloudRepositories: () => repositories,
                sendChatInCloud: () => Promise.reject(new Error('unused')),
            },
        });
        return { backend, requests, row, emit: (result: RuntimeLastChat[]) => observer?.(result) };
    };

    it('reads the newest messages without a hole above older cached ones', async () => {
        const room = cutRoom({ cached: numbers(1, 40), head: 100, rowsPerPage: 8 });
        const messages = await room.backend.messages('r1', { limit: 20 });
        expect(messages.map(message => message.chatNo)).toEqual(numbers(81, 100));
    });

    it('reads the messages before a number without a hole either', async () => {
        const room = cutRoom({ cached: numbers(1, 40), head: 100, rowsPerPage: 8 });
        const messages = await room.backend.messages('r1', { limit: 20, before: 90 });
        expect(messages.map(message => message.chatNo)).toEqual(numbers(70, 89));
    });

    it('asks once when the server answers the whole page, its newest numbers missing or not', async () => {
        const room = cutRoom({ cached: [], head: 100, rowsPerPage: Infinity, absent: [99, 100] });
        await room.backend.messages('r1', { limit: 20 });
        expect(room.requests).toEqual([[undefined, 20]]);
    });

    it('reads a whole page when the number asked below is past the newest message', async () => {
        const room = cutRoom({ cached: numbers(1, 40), head: 100, rowsPerPage: 8 });
        const messages = await room.backend.messages('r1', { limit: 20, before: 500 });
        expect(messages.map(message => message.chatNo)).toEqual(numbers(81, 100));

        const whole = cutRoom({ cached: [], head: 100, rowsPerPage: Infinity });
        await whole.backend.messages('r1', { limit: 20, before: 500 });
        expect(whole.requests).toEqual([[500, 20]]);
    });

    it('fails rather than list messages with a hole when the history cannot be read down', async () => {
        const room = cutRoom({ cached: numbers(1, 40), head: 200, rowsPerPage: 1 });
        await expect(room.backend.messages('r1', { limit: 100 })).rejects.toThrow('could not be read');
    });

    it('delivers every message of a gap that comes in several pages', async () => {
        const room = cutRoom({ cached: [], head: 30, rowsPerPage: 8 });
        const seen: number[] = [];
        const stop = room.backend.subscribe(incoming => seen.push(incoming.message.chatNo));
        await new Promise(resolve => setTimeout(resolve, 0));
        room.emit([{ channelId: 'r1', lastNo: 5, chat: null }]);
        room.emit([{ channelId: 'r1', lastNo: 30, chat: room.row(30) }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(seen).toEqual(numbers(6, 30));
        stop();
    });

    const follow = async (room: ReturnType<typeof cutRoom>, from: number, to: number, newestFeed = to) => {
        const seen: number[] = [];
        const gaps: AgentCoverageGap[] = [];
        const stop = room.backend.subscribe(incoming => seen.push(incoming.message.chatNo), {
            onGap: ({ cloudId: _cloudId, ...gap }) => gaps.push(gap),
        });
        await new Promise(resolve => setTimeout(resolve, 0));
        room.emit([{ channelId: 'r1', lastNo: from, chat: null }]);
        room.emit([{ channelId: 'r1', lastNo: to, chat: room.row(newestFeed) }]);
        await new Promise(resolve => setTimeout(resolve, 10));
        stop();
        return { seen, gaps };
    };

    it('reports no gap when every number after the last seen one was read', async () => {
        const room = cutRoom({ cached: [], head: 30, rowsPerPage: 8, absent: [12, 13] });
        const { seen, gaps } = await follow(room, 5, 30);
        expect(seen).toEqual(numbers(6, 30).filter(no => no !== 12 && no !== 13));
        expect(gaps).toEqual([]);
    });

    it('reports the numbers below the newest 50 as a gap instead of skipping them silently', async () => {
        const room = cutRoom({ cached: [], head: 125, rowsPerPage: Infinity });
        const { seen, gaps } = await follow(room, 5, 125);
        expect(seen).toEqual(numbers(76, 125));
        expect(gaps).toEqual([{ channelId: 'r1', from: 6, to: 75, reason: 'capped' }]);
    });

    it('fetches a number the cache lacks among the newest 50 instead of delivering an older cached one', async () => {
        const room = cutRoom({ cached: numbers(1, 125).filter(no => no !== 80), head: 125, rowsPerPage: Infinity });
        const { seen, gaps } = await follow(room, 5, 125);
        expect(seen).toEqual(numbers(76, 125));
        expect(gaps).toEqual([{ channelId: 'r1', from: 6, to: 75, reason: 'capped' }]);
    });

    it('reports the numbers a stopped read did not reach, and delivers only the ones above them', async () => {
        const room = cutRoom({ cached: [], head: 30, rowsPerPage: 8, stallAt: 15 });
        const { seen, gaps } = await follow(room, 5, 30);
        expect(seen).toEqual(numbers(15, 30));
        expect(gaps).toEqual([{ channelId: 'r1', from: 6, to: 14, reason: 'unread' }]);
    });

    it('delivers the unbroken run it holds below the newest number when the read fails, and reports the rest', async () => {
        const room = cutRoom({ cached: [], head: 30, rowsPerPage: 8, failAfterRequests: 1 });
        const { seen, gaps } = await follow(room, 5, 30);
        expect(seen).toEqual(numbers(23, 30));
        expect(gaps).toEqual([{ channelId: 'r1', from: 6, to: 22, reason: 'unread' }]);
    });

    it('reports a number missing above the newest feed message when the read fails', async () => {
        const room = cutRoom({ cached: [9, 11, 12], head: 12, rowsPerPage: 8, failAfterRequests: 0 });
        const { seen, gaps } = await follow(room, 5, 12, 8);
        expect(seen).toEqual([11, 12]);
        expect(gaps).toEqual([{ channelId: 'r1', from: 6, to: 10, reason: 'unread' }]);
    });

    it('delivers a cached newest reply although an older number cannot be read', async () => {
        const room = cutRoom({ cached: [7], head: 7, rowsPerPage: 8, failAfterRequests: 0 });
        const { seen, gaps } = await follow(room, 5, 7, 5);
        expect(seen).toEqual([7]);
        expect(gaps).toEqual([{ channelId: 'r1', from: 6, to: 6, reason: 'unread' }]);
    });

    it('reports every number as a gap when the cache cannot be read and the newest feed message is older', async () => {
        const room = cutRoom({ cached: numbers(1, 12), head: 12, rowsPerPage: 8, cacheFails: true });
        const { seen, gaps } = await follow(room, 5, 12, 8);
        expect(seen).toEqual([]);
        expect(gaps).toEqual([{ channelId: 'r1', from: 6, to: 12, reason: 'unread' }]);
    });

    it('keeps the capped and the unread parts apart when the cache cannot be read', async () => {
        const room = cutRoom({ cached: [], head: 125, rowsPerPage: 8, cacheFails: true });
        const { seen, gaps } = await follow(room, 5, 125);
        expect(seen).toEqual([125]);
        expect(gaps).toEqual([
            { channelId: 'r1', from: 6, to: 75, reason: 'capped' },
            { channelId: 'r1', from: 76, to: 124, reason: 'unread' },
        ]);
    });

    it('reports a capped gap and an unread gap side by side, oldest first', async () => {
        const room = cutRoom({ cached: [], head: 125, rowsPerPage: 8, stallAt: 102 });
        const { seen, gaps } = await follow(room, 5, 125);
        expect(seen).toEqual(numbers(102, 125));
        expect(gaps).toEqual([
            { channelId: 'r1', from: 6, to: 75, reason: 'capped' },
            { channelId: 'r1', from: 76, to: 101, reason: 'unread' },
        ]);
    });
});
