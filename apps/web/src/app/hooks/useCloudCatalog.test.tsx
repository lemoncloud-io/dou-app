import { createElement } from 'react';
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

let relayVerified = false;
let mockIsAuthenticated = true;
let mockIsAccountGuest = false;
const mockFetchCloudCatalog = jest.fn();

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: { useSessionAuth: () => ({ isAuthenticated: mockIsAuthenticated }) },
        connection: {
            RELAY_SLOT: 'default',
            useSlotVerified: () => relayVerified,
        },
        data: {
            cloudsKeys: {
                all: ['clouds'],
                list: (params: unknown) => ['clouds', 'list', params],
            },
            useRuntimeRepositories: () => ({ cloud: { fetchCloudCatalog: mockFetchCloudCatalog } }),
        },
    })
);

jest.mock('./useMyUser', () => ({ useIsAccountGuest: () => mockIsAccountGuest }));

import { useClouds } from './useCloudCatalog';

beforeEach(() => {
    relayVerified = false;
    mockIsAuthenticated = true;
    mockIsAccountGuest = false;
    mockFetchCloudCatalog.mockReset();
});

describe('useClouds', () => {
    const renderClouds = (params?: Record<string, unknown>) => {
        const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const wrapper = ({ children }: { children: ReactNode }) =>
            createElement(QueryClientProvider, { client: queryClient }, children);
        return { queryClient, ...renderHook(() => useClouds(params), { wrapper }) };
    };

    it('reads the catalog with the params as given, under a key built from the same params', async () => {
        mockFetchCloudCatalog.mockResolvedValue({ list: [] });
        const { queryClient } = renderClouds({ limit: -1 });

        await waitFor(() => expect(mockFetchCloudCatalog).toHaveBeenCalledWith({ limit: -1 }));
        expect(queryClient.getQueryData(['clouds', 'list', { limit: -1 }])).toEqual({ list: [] });
    });

    it('does not read the catalog while signed out', async () => {
        mockIsAuthenticated = false;
        const { result } = renderClouds({ limit: -1 });

        await act(async () => undefined);
        expect(mockFetchCloudCatalog).not.toHaveBeenCalled();
        expect(result.current.fetchStatus).toBe('idle');
    });

    it('answers a guest account with an empty catalog without asking the relay', async () => {
        mockIsAccountGuest = true;
        const { result } = renderClouds({ limit: -1 });

        await waitFor(() => expect(result.current.isSuccess).toBe(true));
        expect(result.current.data?.list).toEqual([]);
        expect(mockFetchCloudCatalog).not.toHaveBeenCalled();

        await act(async () => void (await result.current.refetch()));
        expect(mockFetchCloudCatalog).not.toHaveBeenCalled();
    });

    it("reads the account's catalog once the guest signs in, not the guest's empty answer", async () => {
        mockIsAccountGuest = true;
        mockFetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }] });
        const { result, rerender } = renderClouds({ limit: -1 });
        await waitFor(() => expect(result.current.isSuccess).toBe(true));

        mockIsAccountGuest = false;
        rerender();

        await waitFor(() => expect(result.current.data?.list).toEqual([{ id: 'c1' }]));
        expect(mockFetchCloudCatalog).toHaveBeenCalledTimes(1);
    });
});
