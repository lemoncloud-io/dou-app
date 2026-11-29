import { beforeEach, describe, expect, it, vi } from 'vitest';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

const fetchCloudCatalog = vi.hoisted(() => vi.fn());
const relayVerified = vi.hoisted(() => ({ current: false }));
const authenticated = vi.hoisted(() => ({ current: true }));
const useSlotVerified = vi.hoisted(() => vi.fn((_slot: string) => relayVerified.current));
const relayAccount = vi.hoisted(() => ({ current: { userRole: 'user' } as { userRole: string } | null }));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useSessionAuth: () => ({ isAuthenticated: authenticated.current }),
            getRelaySessionUser: () => relayAccount.current,
            useGlobalSession: () => ({ relayUser: relayAccount.current }),
        },
        connection: { useSlotVerified, RELAY_SLOT: 'relay' },
        data: {
            useRuntimeRepositories: () => ({ cloud: { fetchCloudCatalog } }),
            cloudsKeys: { all: ['clouds'], list: (params: unknown) => ['clouds', params] },
        },
    })
);

import { runtime } from '@chatic/runtime-react';

import { useCloudSessionCatalog } from './useCloudCatalog';

const renderWith = <T,>(hook: () => T) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return { ...renderHook(hook, { wrapper }), client };
};

const renderAlone = () => renderWith(() => useCloudSessionCatalog());

const render = () =>
    renderWith(() => {
        runtime.data.useCloudCatalogRelayResync();
        return useCloudSessionCatalog();
    });

const renderTwice = () =>
    renderWith(() => {
        runtime.data.useCloudCatalogRelayResync();
        useCloudSessionCatalog();
        return useCloudSessionCatalog();
    });

const settle = async (client: QueryClient) => {
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(async () => undefined);
};

beforeEach(() => {
    vi.clearAllMocks();
    relayVerified.current = false;
    authenticated.current = true;
    relayAccount.current = { userRole: 'user' };
});

describe('useCloudSessionCatalog — aligned with web', () => {
    it('answers a guest account with an empty catalog without asking the relay', async () => {
        relayAccount.current = { userRole: 'guest' };
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }] });
        const { result, client } = renderAlone();
        await settle(client);

        expect(result.current.clouds).toEqual([]);
        expect(fetchCloudCatalog).not.toHaveBeenCalled();
    });

    it('leaves the re-read on relay verification to the one resync the app mounts', async () => {
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result, rerender, client } = renderAlone();
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        relayVerified.current = true;
        rerender();
        await settle(client);

        expect(fetchCloudCatalog).toHaveBeenCalledTimes(1);
    });
});

describe('useCloudSessionCatalog with the resync DesktopRuntime mounts', () => {
    it('reports a failed read once it has settled', async () => {
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result } = render();

        await waitFor(() => expect(result.current.isCloudsError).toBe(true));
    });

    it('keeps reporting the failure while a retry runs, and clears it when the retry lands', async () => {
        fetchCloudCatalog.mockRejectedValueOnce(new Error('Network Error'));
        const { result } = render();
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        let resolveRetry: (value: { list: unknown[] }) => void = () => undefined;
        fetchCloudCatalog.mockReturnValueOnce(new Promise(resolve => (resolveRetry = resolve)));
        act(() => void result.current.refetchClouds());
        await waitFor(() => expect(result.current.isFetchingClouds).toBe(true));
        expect(result.current.isCloudsError).toBe(true);

        await act(async () => resolveRetry({ list: [] }));
        await waitFor(() => expect(result.current.isCloudsError).toBe(false));
    });

    it('reads again once the relay socket verifies, when the read before it failed', async () => {
        fetchCloudCatalog.mockRejectedValueOnce(new Error('Network Error'));
        const { result, rerender } = render();
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        fetchCloudCatalog.mockResolvedValueOnce({ list: [{ id: 'c1' }] });
        relayVerified.current = true;
        rerender();

        await waitFor(() => expect(result.current.isCloudsError).toBe(false));
        expect(result.current.clouds).toEqual([{ id: 'c1' }]);
        expect(useSlotVerified).toHaveBeenCalledWith('relay');
    });

    it('does not read again for a session that has ended, though the relay socket verifies', async () => {
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result, rerender, client } = render();
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        authenticated.current = false;
        relayVerified.current = true;
        rerender();
        await settle(client);

        expect(fetchCloudCatalog).toHaveBeenCalledTimes(1);
    });

    it('reads once more and then leaves the failure standing, when the relay socket is already verified', async () => {
        relayVerified.current = true;
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result, client } = render();

        await waitFor(() => expect(fetchCloudCatalog).toHaveBeenCalledTimes(2));
        await settle(client);

        expect(fetchCloudCatalog).toHaveBeenCalledTimes(2);
        expect(result.current.isCloudsError).toBe(true);
    });

    it('does not read again when the relay socket verifies after a read that succeeded', async () => {
        fetchCloudCatalog.mockResolvedValue({ list: [] });
        const { rerender, client } = render();
        await settle(client);

        relayVerified.current = true;
        rerender();
        await settle(client);

        expect(fetchCloudCatalog).toHaveBeenCalledTimes(1);
    });

    it('sends one re-read for every mounted consumer together, when a refresh of a loaded list failed', async () => {
        fetchCloudCatalog.mockResolvedValueOnce({ list: [{ id: 'c1' }] });
        const { result, rerender, client } = renderTwice();
        await waitFor(() => expect(result.current.clouds).toEqual([{ id: 'c1' }]));

        fetchCloudCatalog.mockRejectedValueOnce(new Error('Network Error'));
        act(() => void result.current.refetchClouds());
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }] });
        relayVerified.current = true;
        rerender();

        await waitFor(() => expect(result.current.isCloudsError).toBe(false));
        await settle(client);
        expect(fetchCloudCatalog).toHaveBeenCalledTimes(3);
    });
});
