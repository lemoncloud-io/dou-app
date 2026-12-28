import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook as renderBareHook } from '@testing-library/react';

import { SWITCH_CLOUD_MUTATION_KEY, SWITCH_SITE_MUTATION_KEY } from '@chatic/runtime/api/session';

import { useSessionSelection } from '../../session';
import { useChannelMutations } from './useChannelMutations';
import { useRuntimeRepositories } from './useRuntimeRepositories';

const mockLive = { cloud: { cloudId: 'cloud-1' as string | null, siteId: 'site-1' as string | null } };
jest.mock('@chatic/runtime/api/session', () => ({
    ...jest.requireActual('@chatic/runtime/api/session'),
    getGlobalSessionContext: () => mockLive,
}));
jest.mock('../../session', () => ({ useSessionSelection: jest.fn() }));
jest.mock('./useRuntimeRepositories', () => ({ useRuntimeRepositories: jest.fn() }));
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));

const channel = {
    createChannel: jest.fn(),
    updateChannel: jest.fn(),
    deleteChannel: jest.fn(),
    leaveChannel: jest.fn(),
    inviteChannel: jest.fn(),
};
const join = { cacheWrite: jest.fn(), updateJoin: jest.fn() };

let queryClient: QueryClient;
const renderHook = <T>(hook: () => T) =>
    renderBareHook(hook, {
        wrapper: ({ children }: { children: ReactNode }) =>
            createElement(QueryClientProvider, { client: queryClient }, children),
    });

const startSwitch = (mutationKey: readonly unknown[]) => {
    let settle!: () => void;
    const done = new Promise<void>(resolve => (settle = resolve));
    let inside: () => void = () => undefined;
    const running = queryClient
        .getMutationCache()
        .build(queryClient, {
            mutationKey,
            mutationFn: async () => {
                await done;
                inside();
            },
        })
        .execute(undefined);
    return {
        settle: async (withinSwitch: () => void = () => undefined) => {
            inside = withinSwitch;
            settle();
            await running;
        },
    };
};

beforeEach(() => {
    jest.clearAllMocks();
    queryClient = new QueryClient();
    mockLive.cloud = { cloudId: 'cloud-1', siteId: 'site-1' };
    (useSessionSelection as jest.Mock).mockImplementation(() => ({
        selectedCloudId: mockLive.cloud.cloudId ?? 'default',
        selectedSiteId: mockLive.cloud.siteId,
    }));
    (useRuntimeRepositories as jest.Mock).mockReturnValue({ channel, join });
    channel.createChannel.mockResolvedValue({ id: 'C-new', sid: 'site-1' });
    channel.updateChannel.mockResolvedValue({ id: 'C1' });
    channel.deleteChannel.mockResolvedValue({ id: 'C1' });
    channel.leaveChannel.mockResolvedValue({ id: 'C1' });
    channel.inviteChannel.mockResolvedValue({ id: 'C1' });
    join.cacheWrite.mockResolvedValue(undefined);
    join.updateJoin.mockResolvedValue({ delivered: Promise.resolve() });
});

describe('useChannelMutations — create', () => {
    it('creates at once in the selected place when no switch is running', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.createChannel({ stereo: 'private', name: 'design' } as never);
        });

        expect(channel.createChannel).toHaveBeenCalledWith({ stereo: 'private', name: 'design' }, 'site-1');
    });

    it.each([
        ['place', SWITCH_SITE_MUTATION_KEY],
        ['cloud', SWITCH_CLOUD_MUTATION_KEY],
    ])('waits for a running %s switch before it asks the server', async (_kind, key) => {
        const running = startSwitch(key);
        const { result } = renderHook(() => useChannelMutations());

        let created: Promise<unknown> = Promise.resolve();
        act(() => {
            created = result.current.createChannel({ stereo: 'private', name: 'design' } as never);
        });
        await act(async () => undefined);
        expect(channel.createChannel).not.toHaveBeenCalled();
        expect(result.current.isPending.start).toBe(true);
        expect(result.current.isMutating).toBe(true);

        await act(async () => {
            await running.settle();
            await created;
        });
        expect(channel.createChannel).toHaveBeenCalledWith({ stereo: 'private', name: 'design' }, 'site-1');
        expect(result.current.isPending.start).toBe(false);
    });

    it('creates nothing when the switch it waited for moved the place', async () => {
        const running = startSwitch(SWITCH_SITE_MUTATION_KEY);
        const { result } = renderHook(() => useChannelMutations());

        let refused: Promise<void> = Promise.resolve();
        act(() => {
            refused = expect(
                result.current.createChannel({ stereo: 'private', name: 'design' } as never)
            ).rejects.toThrow('the place changed');
        });
        await act(async () => {
            await running.settle(() => {
                mockLive.cloud = { cloudId: 'cloud-1', siteId: 'site-0' };
            });
            await refused;
        });

        expect(channel.createChannel).not.toHaveBeenCalled();
    });

    it('creates nothing when the switch it waited for moved the cloud', async () => {
        const running = startSwitch(SWITCH_CLOUD_MUTATION_KEY);
        const { result } = renderHook(() => useChannelMutations());

        let refused: Promise<void> = Promise.resolve();
        act(() => {
            refused = expect(
                result.current.createChannel({ stereo: 'private', name: 'design' } as never)
            ).rejects.toThrow('the place changed');
        });
        await act(async () => {
            await running.settle(() => {
                mockLive.cloud = { cloudId: 'cloud-2', siteId: 'site-1' };
            });
            await refused;
        });

        expect(channel.createChannel).not.toHaveBeenCalled();
    });

    it('reads a session with no cloud id as the default cloud the selection reports', async () => {
        mockLive.cloud = { cloudId: null, siteId: 'site-1' };
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.createChannel({ stereo: 'private', name: 'design' } as never);
        });

        expect(channel.createChannel).toHaveBeenCalledWith({ stereo: 'private', name: 'design' }, 'site-1');
    });

    it('refuses a channel without a stereo before anything else', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await expect(result.current.createChannel({ name: 'design' } as never)).rejects.toThrow('stereo is required');
        expect(channel.createChannel).not.toHaveBeenCalled();
    });
});

describe('useChannelMutations — kick and leave', () => {
    it('marks the removed member kicked in the local join cache after a kick', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.leaveChannel({ channelId: 'C1', userId: 'u2' } as never);
        });

        expect(channel.leaveChannel).toHaveBeenCalledWith({ channelId: 'C1', userId: 'u2' });
        expect(join.cacheWrite).toHaveBeenCalledWith({
            id: 'C1@u2',
            channelId: 'C1',
            userId: 'u2',
            joined: 0,
            reason: 'kicked',
        });
        expect(channel.leaveChannel.mock.invocationCallOrder[0]).toBeLessThan(
            join.cacheWrite.mock.invocationCallOrder[0]
        );
    });

    it('writes no join row when I leave myself', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.leaveChannel({ channelId: 'C1' } as never);
        });

        expect(channel.leaveChannel).toHaveBeenCalledWith({ channelId: 'C1' });
        expect(join.cacheWrite).not.toHaveBeenCalled();
    });

    it('writes no join row when the server refused the kick', async () => {
        channel.leaveChannel.mockRejectedValue(new Error('403'));
        const { result } = renderHook(() => useChannelMutations());

        await expect(result.current.leaveChannel({ channelId: 'C1', userId: 'u2' } as never)).rejects.toThrow('403');
        expect(join.cacheWrite).not.toHaveBeenCalled();
    });

    it('fails the kick when the local mark could not be written', async () => {
        join.cacheWrite.mockRejectedValue(new Error('store closed'));
        const { result } = renderHook(() => useChannelMutations());

        await expect(result.current.leaveChannel({ channelId: 'C1', userId: 'u2' } as never)).rejects.toThrow(
            'store closed'
        );
    });
});

describe('useChannelMutations — the rest', () => {
    it('passes an update through whole, a photo-only one included', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.updateChannel({ channelId: 'C1', thumbnail: 'https://img' } as never);
            await result.current.updateChannel({ channelId: 'C1', name: 'new' } as never);
        });

        expect(channel.updateChannel.mock.calls).toEqual([
            [{ channelId: 'C1', thumbnail: 'https://img' }],
            [{ channelId: 'C1', name: 'new' }],
        ]);
    });

    it('sends an upload id alone, and empties both image fields when the image was removed', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.updateChannel({ channelId: 'C1', uploadId: '9' } as never);
            await result.current.updateChannel({ channelId: 'C1' } as never, null);
        });

        expect(channel.updateChannel.mock.calls).toEqual([
            [{ channelId: 'C1', uploadId: '9' }],
            [{ channelId: 'C1', uploadId: '', thumbnail: '' }],
        ]);
    });

    it('refuses an update with nothing to change', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await expect(result.current.updateChannel({ channelId: 'C1' } as never)).rejects.toThrow(
            'name, desc or thumbnail is required'
        );
        expect(channel.updateChannel).not.toHaveBeenCalled();
    });

    it.each([
        ['updateChannel', { name: 'x' }],
        ['deleteChannel', {}],
        ['leaveChannel', {}],
        ['inviteChannel', { userIds: ['u2'] }],
    ] as const)('%s refuses a call without a channel id', async (name, rest) => {
        const { result } = renderHook(() => useChannelMutations());

        await expect(
            (result.current[name] as (payload: unknown) => Promise<unknown>)({ channelId: '', ...rest })
        ).rejects.toThrow('channelId is required');
    });

    it('refuses an invite of nobody', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await expect(result.current.inviteChannel({ channelId: 'C1', userIds: [] } as never)).rejects.toThrow(
            'userIds is required'
        );
        expect(channel.inviteChannel).not.toHaveBeenCalled();
    });

    it('deletes and invites through the channel repository', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.deleteChannel({ channelId: 'C1' } as never);
            await result.current.inviteChannel({ channelId: 'C1', userIds: ['u2'] } as never);
        });

        expect(channel.deleteChannel).toHaveBeenCalledWith({ channelId: 'C1' });
        expect(channel.inviteChannel).toHaveBeenCalledWith({ channelId: 'C1', userIds: ['u2'] });
    });

    it('sets my notification for a channel and resolves once the write is delivered', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await act(async () => {
            await result.current.setChannelNotify({ channelId: 'C1', userId: 'me', notify: 'mention' as never });
        });

        expect(join.updateJoin).toHaveBeenCalledWith({ channelId: 'C1', userId: 'me', notify: 'mention' });
    });

    it('refuses a notification setting without a user', async () => {
        const { result } = renderHook(() => useChannelMutations());

        await expect(
            result.current.setChannelNotify({ channelId: 'C1', userId: '', notify: 'all' as never })
        ).rejects.toThrow('userId is required');
    });

    it('keeps a pending flag per action and clears it when the action fails', async () => {
        let fail!: (error: Error) => void;
        channel.deleteChannel.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
        const { result } = renderHook(() => useChannelMutations());

        let deleting: Promise<unknown> = Promise.resolve();
        act(() => {
            deleting = result.current.deleteChannel({ channelId: 'C1' } as never).catch(() => null);
        });
        expect(result.current.isPending.delete).toBe(true);
        expect(result.current.isPending.update).toBe(false);
        expect(result.current.isMutating).toBe(true);

        await act(async () => {
            fail(new Error('offline'));
            await deleting;
        });
        expect(result.current.isPending.delete).toBe(false);
        expect(result.current.isMutating).toBe(false);
    });
});
