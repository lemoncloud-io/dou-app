import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook as renderBareHook } from '@testing-library/react';

const mockLive = { cloudId: 'cloud-1', siteId: 'site-1' as string | null };
const createChannel = jest.fn();
const repositories = { channel: { createChannel }, join: {} };

jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: { useRuntimeRepositories: () => repositories },
        session: {
            useSessionSelection: () => ({ selectedCloudId: mockLive.cloudId, selectedSiteId: mockLive.siteId }),
            getGlobalSessionContext: () => ({ cloud: { ...mockLive } }),
            SWITCH_SITE_MUTATION_KEY: ['switch-site'],
            SWITCH_CLOUD_MUTATION_KEY: ['switch-cloud'],
        },
    })
);

import { useChannelMutations } from './useChannelMutations';

let queryClient: QueryClient;
const renderHook = <T>(hook: () => T) =>
    renderBareHook(hook, {
        wrapper: ({ children }: { children: ReactNode }) =>
            createElement(QueryClientProvider, { client: queryClient }, children),
    });

const startSwitch = (mutationKey: string[]) => {
    let settle: () => void = () => undefined;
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
    mockLive.cloudId = 'cloud-1';
    mockLive.siteId = 'site-1';
    createChannel.mockResolvedValue({ id: 'C-new', sid: 'site-1' });
});

describe('useChannelMutations — creating a channel during a switch', () => {
    it('waits for a running place switch before it asks the server', async () => {
        const placeSwitch = startSwitch(['switch-site']);
        const { result } = renderHook(() => useChannelMutations());

        let created: Promise<unknown> = Promise.resolve();
        act(() => {
            created = result.current.createChannel({ stereo: 'private', name: 'design' } as never);
        });
        await act(async () => undefined);
        expect(createChannel).not.toHaveBeenCalled();

        await act(async () => {
            await placeSwitch.settle();
            await created;
        });
        expect(createChannel).toHaveBeenCalledWith({ stereo: 'private', name: 'design' }, 'site-1');
    });

    it('creates nothing when the switch it waited for moved the place', async () => {
        const placeSwitch = startSwitch(['switch-site']);
        const { result } = renderHook(() => useChannelMutations());

        let refused: Promise<void> = Promise.resolve();
        act(() => {
            refused = expect(
                result.current.createChannel({ stereo: 'private', name: 'design' } as never)
            ).rejects.toThrow('the place changed');
        });
        await act(async () => {
            await placeSwitch.settle(() => {
                mockLive.siteId = 'site-0';
            });
            await refused;
        });

        expect(createChannel).not.toHaveBeenCalled();
    });
});
