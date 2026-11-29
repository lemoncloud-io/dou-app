import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';

import { SWITCH_CLOUD_MUTATION_KEY, SWITCH_SITE_MUTATION_KEY } from '@chatic/runtime/api/session';

import { useSwitchGuard } from './useSwitchGuard';

const mockSession = { cloud: { cloudId: 'c1' as string | null, siteId: 'p1' as string | null } };
jest.mock('@chatic/runtime/api/session', () => ({
    ...jest.requireActual('@chatic/runtime/api/session'),
    getGlobalSessionContext: () => mockSession,
}));

const renderGuard = (queryClient: QueryClient) =>
    renderHook(() => useSwitchGuard(), {
        wrapper: ({ children }: { children: ReactNode }) =>
            createElement(QueryClientProvider, { client: queryClient }, children),
    });

const startSwitch = (queryClient: QueryClient, mutationKey: readonly unknown[]) => {
    let finish!: () => void;
    const done = new Promise<void>(resolve => (finish = resolve));
    const running = queryClient
        .getMutationCache()
        .build(queryClient, { mutationKey, mutationFn: () => done })
        .execute(undefined);
    return {
        finish: async () => {
            finish();
            await running;
        },
    };
};

const settledWithin = async (promise: Promise<void>): Promise<boolean> => {
    let settled = false;
    void promise.then(() => (settled = true));
    await new Promise(resolve => setTimeout(resolve, 0));
    return settled;
};

describe('useSwitchGuard', () => {
    beforeEach(() => {
        mockSession.cloud = { cloudId: 'c1', siteId: 'p1' };
    });

    it('settles at once when no place or cloud switch is running', async () => {
        const { result } = renderGuard(new QueryClient());

        await expect(settledWithin(result.current.switchesSettled())).resolves.toBe(true);
    });

    it.each([
        ['place', SWITCH_SITE_MUTATION_KEY],
        ['cloud', SWITCH_CLOUD_MUTATION_KEY],
    ])('waits for a running %s switch to finish', async (_kind, key) => {
        const queryClient = new QueryClient();
        const { result } = renderGuard(queryClient);
        const running = startSwitch(queryClient, key);

        const settled = result.current.switchesSettled();
        await expect(settledWithin(settled)).resolves.toBe(false);

        await running.finish();
        await expect(settledWithin(settled)).resolves.toBe(true);
    });

    it('waits until both switches are done, not just the first', async () => {
        const queryClient = new QueryClient();
        const { result } = renderGuard(queryClient);
        const place = startSwitch(queryClient, SWITCH_SITE_MUTATION_KEY);
        const cloud = startSwitch(queryClient, SWITCH_CLOUD_MUTATION_KEY);

        const settled = result.current.switchesSettled();
        await place.finish();
        await expect(settledWithin(settled)).resolves.toBe(false);

        await cloud.finish();
        await expect(settledWithin(settled)).resolves.toBe(true);
    });

    it('reads the session selection as it is now, not as it was at render', () => {
        const { result } = renderGuard(new QueryClient());

        expect(result.current.liveSelection()).toEqual({ cloudId: 'c1', placeId: 'p1' });
        mockSession.cloud = { cloudId: 'c2', siteId: null };
        expect(result.current.liveSelection()).toEqual({ cloudId: 'c2', placeId: null });
    });

    it('keeps one identity across renders with the same query client', () => {
        const { result, rerender } = renderGuard(new QueryClient());
        const first = result.current;

        rerender();

        expect(result.current).toBe(first);
    });
});
