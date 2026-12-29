import type { ChatSyncSnapshot, SyncTargetDescriptor } from '@lemoncloud/chatic-sockets-lib';

import type { SyncSnapshotOf } from '@chatic/sync';

import { coreEngine } from '../../engine/engine';

import { initAppRuntime, resetRuntimeEngine } from '../init';
import {
    fetchRoomFeed,
    isChannelRefused,
    listSyncTargets,
    prefetchRoomFeed,
    primeChatRoom,
    refreshBackgroundClouds,
    registerSyncTarget,
    subscribeBackgroundDeltas,
    subscribeRefusedChannels,
    syncTargetKey,
    updateSyncSnapshot,
} from './syncCommands';

const CHAT_BASELINE = { id: 'ch-1', lastNo: 9, minNo: 0, messages: [] };

const sync = {
    registerTarget: jest.fn(() => jest.fn()),
    updateLocalSnapshot: jest.fn(),
    listTargets: jest.fn(async () => []),
    refreshBackgroundClouds: jest.fn(async () => undefined),
    onBackgroundDelta: jest.fn(() => jest.fn()),
    isChannelRefused: jest.fn(() => true),
    subscribeRefusedChannels: jest.fn(() => jest.fn()),
    fetchRoomFeed: jest.fn(async () => ({ fetchedCount: 3 })),
    prefetchRoomFeed: jest.fn(async () => undefined),
    primeChatRoom: jest.fn(async () => 'ready'),
};

beforeEach(() => {
    jest.clearAllMocks();
    initAppRuntime({
        ...coreEngine,
        sync,
        session: { ...coreEngine.session, snapshot: () => ({ uidByCloud: {} }) },
        data: { ...coreEngine.data, cloudRepositories: () => ({ chat: { cacheReadList: async () => null } }) },
    } as never);
});

afterEach(() => resetRuntimeEngine());

describe("the sync the app drives outside React, through the engine's sync", () => {
    it("registers a target for its cloud and hands back the engine's drop", () => {
        const drop = jest.fn();
        sync.registerTarget.mockReturnValueOnce(drop);

        expect(registerSyncTarget({ type: 'join', id: 'j-1' } as never, { cid: 'c-1' })).toBe(drop);
        expect(sync.registerTarget).toHaveBeenCalledWith({ type: 'join', id: 'j-1' }, { cid: 'c-1' });
    });

    it("passes the cache's baseline on, and lists the targets", async () => {
        updateSyncSnapshot({ type: 'chat', id: 'ch-1' }, CHAT_BASELINE, { cid: 'c-1' });
        await listSyncTargets();

        expect(sync.updateLocalSnapshot).toHaveBeenCalledWith({ type: 'chat', id: 'ch-1' }, CHAT_BASELINE, {
            cid: 'c-1',
        });
        expect(sync.listTargets).toHaveBeenCalledTimes(1);
    });

    it('takes no chat baseline that misses a part, and leaves the other domains open', () => {
        type Without<TField extends keyof ChatSyncSnapshot, TTarget extends SyncTargetDescriptor> =
            Omit<ChatSyncSnapshot, TField> extends SyncSnapshotOf<TTarget> ? 'compiles' : 'refused';
        type AnyBaseline = Parameters<typeof updateSyncSnapshot>[1];

        const chat: Without<'messages' | 'minNo', { type: 'chat' }> = 'refused';
        const maybeChat: Without<'messages', SyncTargetDescriptor> = 'refused';
        const command: Omit<ChatSyncSnapshot, 'messages'> extends AnyBaseline ? 'compiles' : 'refused' = 'refused';
        updateSyncSnapshot({ type: 'channel', id: 'ch-1' }, { updatedAt: 9 });

        expect([chat, maybeChat, command]).toEqual(['refused', 'refused', 'refused']);
        expect(sync.updateLocalSnapshot).toHaveBeenCalledTimes(1);
    });
});

describe("the room feed, refusals and background clouds, through the engine's sync", () => {
    it('fetch and prefetch a room, and kick the background clouds', async () => {
        await expect(fetchRoomFeed('c-1', 'ch-1', { fresh: true })).resolves.toEqual({ fetchedCount: 3 });
        await prefetchRoomFeed('c-1', 'ch-1');
        refreshBackgroundClouds('c-1');

        expect(sync.fetchRoomFeed).toHaveBeenCalledWith('c-1', 'ch-1', { fresh: true });
        expect(sync.prefetchRoomFeed).toHaveBeenCalledWith('c-1', 'ch-1');
        expect(sync.refreshBackgroundClouds).toHaveBeenCalledWith('c-1');
    });

    it('read refusals and hear them and the background deltas', () => {
        const listener = jest.fn();

        expect(isChannelRefused('ch-1')).toBe(true);
        subscribeRefusedChannels(listener);
        subscribeBackgroundDeltas(listener);

        expect(sync.isChannelRefused).toHaveBeenCalledWith('ch-1');
        expect(sync.subscribeRefusedChannels).toHaveBeenCalledWith(listener);
        expect(sync.onBackgroundDelta).toHaveBeenCalledWith(listener);
    });
});

describe('primeChatRoom', () => {
    it("primes the room through the engine's sync and answers its outcome", async () => {
        const cancelled = () => false;

        await expect(primeChatRoom('c-1', 'ch-1', { cancelled })).resolves.toBe('ready');
        expect(sync.primeChatRoom).toHaveBeenCalledWith('c-1', 'ch-1', { cancelled });
    });
});

describe('syncTargetKey', () => {
    it('keys a target by its type, id and interval', () => {
        expect(syncTargetKey({ type: 'chat', id: 'ch-1', intervalMs: 5000 })).toBe('chat:ch-1:5000');
        expect(syncTargetKey({ type: 'place', id: 'p-1' })).toBe('place:p-1:');
    });

    it('is null for no target', () => {
        expect(syncTargetKey(null)).toBeNull();
    });
});
