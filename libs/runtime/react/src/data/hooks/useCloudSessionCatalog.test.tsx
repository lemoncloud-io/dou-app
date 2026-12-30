import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';

import { createCloudCatalogRelayResyncHook } from './useCloudCatalogRelayResync';
import { createCloudSessionCatalogHook } from './useCloudSessionCatalog';
import type { RuntimeGroups } from './runtimeGroups';

const fetchCloudCatalog = jest.fn();
let authenticated = true;
let relayVerified = false;
let account: { userRole: string } | null = { userRole: 'user' };

const groups = {
    data: {
        useRuntimeRepositories: () => ({ cloud: { fetchCloudCatalog } }),
        cloudsKeys: { all: ['clouds'], list: (params: unknown) => ['clouds', 'list', params] },
    },
    session: {
        useSessionAuth: () => ({ isAuthenticated: authenticated }),
        useGlobalSession: () => ({ account }),
        getRelaySessionUser: () => account,
    },
    connection: { RELAY_SLOT: 'relay', useSlotVerified: () => relayVerified },
} as unknown as RuntimeGroups;

const useCloudSessionCatalog = createCloudSessionCatalogHook(() => groups);
const useCloudCatalogRelayResync = createCloudCatalogRelayResyncHook(() => groups);

const renderWith = <T,>(hook: () => T) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    return { ...renderHook(hook, { wrapper }), client };
};

const settle = async (client: QueryClient) => {
    await waitFor(() => expect(client.isFetching()).toBe(0));
    await act(async () => undefined);
};

beforeEach(() => {
    jest.clearAllMocks();
    authenticated = true;
    relayVerified = false;
    account = { userRole: 'user' };
});

describe('useCloudSessionCatalog', () => {
    it('reads the whole catalog under the key a list of every cloud uses', async () => {
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }] });
        const { result, client } = renderWith(() => useCloudSessionCatalog());

        await waitFor(() => expect(result.current.clouds).toEqual([{ id: 'c1' }]));
        expect(fetchCloudCatalog).toHaveBeenCalledWith({ limit: -1 });
        expect(client.getQueryData(['clouds', 'list', { limit: -1 }])).toMatchObject({ list: [{ id: 'c1' }] });
        expect(result.current.hasCloudCatalog).toBe(true);
    });

    it('dates the list by when its read started, not by when it answered or was patched', async () => {
        const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
        let answer: (value: unknown) => void = () => undefined;
        fetchCloudCatalog.mockReturnValue(new Promise(resolve => (answer = resolve)));
        const { result, client } = renderWith(() => useCloudSessionCatalog());
        await waitFor(() => expect(fetchCloudCatalog).toHaveBeenCalled());
        expect(result.current.cloudsReadAt).toBe(0);

        now.mockReturnValue(9_000);
        answer({ list: [{ id: 'c1' }] });
        await waitFor(() => expect(result.current.hasCloudCatalog).toBe(true));
        expect(result.current.cloudsReadAt).toBe(1_000);

        act(() => {
            client.setQueriesData<{ list: unknown[] }>(
                { queryKey: ['clouds', 'list'] },
                old => old && { ...old, list: [] }
            );
        });
        await waitFor(() => expect(result.current.clouds).toEqual([]));
        expect(result.current.cloudsReadAt).toBe(1_000);
        now.mockRestore();
    });

    it('does not read while signed out', async () => {
        authenticated = false;
        const { result, client } = renderWith(() => useCloudSessionCatalog());
        await settle(client);

        expect(fetchCloudCatalog).not.toHaveBeenCalled();
        expect(result.current.clouds).toEqual([]);
        expect(result.current.hasCloudCatalog).toBe(false);
    });

    it.each([
        ['a guest account', { userRole: 'guest' }],
        ['no relay account', null],
    ])('answers %s with an empty catalog without asking the relay', async (_label, guest) => {
        account = guest;
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }] });
        const { result, client } = renderWith(() => useCloudSessionCatalog());
        await settle(client);

        expect(result.current.clouds).toEqual([]);
        expect(result.current.hasCloudCatalog).toBe(true);
        expect(fetchCloudCatalog).not.toHaveBeenCalled();
    });

    it('reports a failed read once it has settled, both ways', async () => {
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result } = renderWith(() => useCloudSessionCatalog());

        await waitFor(() => expect(result.current.isLastReadFailed).toBe(true));
        expect(result.current.isCloudsError).toBe(true);
    });

    it('clears isCloudsError while a retry runs, but keeps isLastReadFailed until the retry lands', async () => {
        fetchCloudCatalog.mockRejectedValueOnce(new Error('Network Error'));
        const { result } = renderWith(() => useCloudSessionCatalog());
        await waitFor(() => expect(result.current.isLastReadFailed).toBe(true));

        let resolveRetry: (value: { list: unknown[] }) => void = () => undefined;
        fetchCloudCatalog.mockReturnValueOnce(new Promise(resolve => (resolveRetry = resolve)));
        act(() => void result.current.refetchClouds());
        await waitFor(() => expect(result.current.isFetchingClouds).toBe(true));
        expect(result.current.isCloudsError).toBe(false);
        expect(result.current.isLastReadFailed).toBe(true);

        await act(async () => resolveRetry({ list: [] }));
        await waitFor(() => expect(result.current.isLastReadFailed).toBe(false));
    });

    it('does not read again by itself when the relay socket verifies', async () => {
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result, rerender, client } = renderWith(() => useCloudSessionCatalog());
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        relayVerified = true;
        rerender();
        await settle(client);

        expect(fetchCloudCatalog).toHaveBeenCalledTimes(1);
    });
});

describe('useCloudCatalogRelayResync', () => {
    const renderResynced = () =>
        renderWith(() => {
            useCloudCatalogRelayResync();
            return useCloudSessionCatalog();
        });

    it('re-reads a failed catalog when the relay socket verifies', async () => {
        fetchCloudCatalog
            .mockRejectedValueOnce(new Error('Network Error'))
            .mockResolvedValueOnce({ list: [{ id: 'c1' }] });
        const { result, rerender } = renderResynced();
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        relayVerified = true;
        rerender();

        await waitFor(() => expect(result.current.clouds).toEqual([{ id: 'c1' }]));
        expect(fetchCloudCatalog).toHaveBeenCalledTimes(2);
    });

    it('re-reads a read that was still in flight at the edge and failed afterwards', async () => {
        let failInFlightRead!: (error: Error) => void;
        fetchCloudCatalog
            .mockImplementationOnce(() => new Promise((_, reject) => (failInFlightRead = reject)))
            .mockResolvedValueOnce({ list: [{ id: 'c1' }] });
        const { result, rerender } = renderResynced();
        await waitFor(() => expect(fetchCloudCatalog).toHaveBeenCalledTimes(1));

        relayVerified = true;
        rerender();
        await act(async () => failInFlightRead(new Error('Network Error')));

        await waitFor(() => expect(result.current.clouds).toEqual([{ id: 'c1' }]));
        expect(fetchCloudCatalog).toHaveBeenCalledTimes(2);
    });

    it('re-reads once per verification, not again when the re-read fails too', async () => {
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result, rerender, client } = renderResynced();
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        relayVerified = true;
        rerender();
        await waitFor(() => expect(fetchCloudCatalog).toHaveBeenCalledTimes(2));
        await settle(client);
        await act(async () => new Promise(resolve => setTimeout(resolve, 50)));
        expect(fetchCloudCatalog).toHaveBeenCalledTimes(2);

        relayVerified = false;
        rerender();
        relayVerified = true;
        rerender();
        await waitFor(() => expect(fetchCloudCatalog).toHaveBeenCalledTimes(3));
    });

    it('re-reads at once when the relay socket is already verified', async () => {
        relayVerified = true;
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result, client } = renderResynced();

        await waitFor(() => expect(fetchCloudCatalog).toHaveBeenCalledTimes(2));
        await settle(client);
        expect(fetchCloudCatalog).toHaveBeenCalledTimes(2);
        expect(result.current.isCloudsError).toBe(true);
    });

    it('leaves a catalog that already answered alone on the edge', async () => {
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }] });
        const { result, rerender, client } = renderResynced();
        await waitFor(() => expect(result.current.hasCloudCatalog).toBe(true));

        relayVerified = true;
        rerender();
        await settle(client);

        expect(fetchCloudCatalog).toHaveBeenCalledTimes(1);
    });

    it('does not re-read for a session that has ended, though the relay socket verifies', async () => {
        fetchCloudCatalog.mockRejectedValue(new Error('Network Error'));
        const { result, rerender, client } = renderResynced();
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        authenticated = false;
        relayVerified = true;
        rerender();
        await settle(client);

        expect(fetchCloudCatalog).toHaveBeenCalledTimes(1);
    });

    it('sends one re-read for every mounted consumer together', async () => {
        fetchCloudCatalog.mockResolvedValueOnce({ list: [{ id: 'c1' }] });
        const { result, rerender, client } = renderWith(() => {
            useCloudCatalogRelayResync();
            useCloudSessionCatalog();
            return useCloudSessionCatalog();
        });
        await waitFor(() => expect(result.current.clouds).toEqual([{ id: 'c1' }]));

        fetchCloudCatalog.mockRejectedValueOnce(new Error('Network Error'));
        act(() => void result.current.refetchClouds());
        await waitFor(() => expect(result.current.isCloudsError).toBe(true));

        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }] });
        relayVerified = true;
        rerender();

        await waitFor(() => expect(result.current.isCloudsError).toBe(false));
        await settle(client);
        expect(fetchCloudCatalog).toHaveBeenCalledTimes(3);
    });
});
