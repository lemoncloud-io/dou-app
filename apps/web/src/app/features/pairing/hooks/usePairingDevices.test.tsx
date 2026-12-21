import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { useApprovedPairings, useMyDevices, useRevokePairing, useUnlinkDevice } from './usePairingDevices';

const listDevices = jest.fn();
const unlinkDevice = jest.fn();
const listPairings = jest.fn();
const revokePairing = jest.fn();
let mockSelectedCloudId: string | null = null;

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        data: {
            useRuntimeRepositories: () => ({
                user: { listDevices, unlinkDevice },
                pairing: { listPairings, revokePairing },
            }),
        },
        session: { useSessionSelection: () => ({ selectedCloudId: mockSelectedCloudId, selectedSiteId: null }) },
    })
);

const appLikeClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: 1 } } });

const wrapperOf =
    (client: QueryClient) =>
    ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;

beforeEach(() => {
    jest.clearAllMocks();
    mockSelectedCloudId = null;
    listDevices.mockResolvedValue({ list: [], at: 0 });
    unlinkDevice.mockResolvedValue({ id: 'd', marked: true, closed: true });
    listPairings.mockResolvedValue({ list: [] });
    revokePairing.mockResolvedValue({ pairingId: 'p', status: 'revoked' });
});

describe('pairing device queries (web)', () => {
    it('keys the device list by the selected cloud', async () => {
        mockSelectedCloudId = '1000002';
        const client = appLikeClient();
        renderHook(() => useMyDevices(), { wrapper: wrapperOf(client) });
        await waitFor(() => expect(listDevices).toHaveBeenCalledTimes(1));

        expect(
            client.getQueryCache().find({ queryKey: ['devices', 'list', { filters: { cloudId: '1000002' } }] })
        ).toBeTruthy();
    });

    it('keys the device list by a null cloud on the relay', async () => {
        const client = appLikeClient();
        renderHook(() => useMyDevices(), { wrapper: wrapperOf(client) });
        await waitFor(() => expect(listDevices).toHaveBeenCalledTimes(1));

        expect(
            client.getQueryCache().find({ queryKey: ['devices', 'list', { filters: { cloudId: null } }] })
        ).toBeTruthy();
    });

    it('reads the device list again every time a screen mounts it, despite the app-wide stale time', async () => {
        const client = appLikeClient();
        const first = renderHook(() => useMyDevices(), { wrapper: wrapperOf(client) });
        await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
        first.unmount();

        renderHook(() => useMyDevices(), { wrapper: wrapperOf(client) });

        await waitFor(() => expect(listDevices).toHaveBeenCalledTimes(2));
    });

    it('reads the approved sign-ins again on every mount, and only when asked to', async () => {
        const client = appLikeClient();
        renderHook(() => useApprovedPairings(false), { wrapper: wrapperOf(client) });
        expect(listPairings).not.toHaveBeenCalled();

        const first = renderHook(() => useApprovedPairings(true), { wrapper: wrapperOf(client) });
        await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
        first.unmount();
        renderHook(() => useApprovedPairings(true), { wrapper: wrapperOf(client) });

        await waitFor(() => expect(listPairings).toHaveBeenCalledTimes(2));
    });

    it('never retries the device list but lets the approved sign-ins take the app-wide retry', async () => {
        const client = appLikeClient();
        renderHook(() => useMyDevices(), { wrapper: wrapperOf(client) });
        renderHook(() => useApprovedPairings(true), { wrapper: wrapperOf(client) });
        await waitFor(() => expect(listPairings).toHaveBeenCalled());

        expect(client.getQueryCache().find({ queryKey: ['devices', 'list'], exact: false })?.options.retry).toBe(false);
        expect(client.getQueryCache().find({ queryKey: ['pairings', 'list'], exact: false })?.options.retry).toBe(1);
    });

    it('reads the device list again after an unlink, even a failed one', async () => {
        unlinkDevice.mockRejectedValueOnce(new Error('500'));
        const client = appLikeClient();
        renderHook(() => useMyDevices(), { wrapper: wrapperOf(client) });
        await waitFor(() => expect(listDevices).toHaveBeenCalledTimes(1));
        const unlink = renderHook(() => useUnlinkDevice(), { wrapper: wrapperOf(client) });

        await act(async () => {
            await unlink.result.current.mutateAsync('d').catch(() => undefined);
        });

        await waitFor(() => expect(listDevices).toHaveBeenCalledTimes(2));
    });

    it('reads the approved sign-ins again after a revoke, even a failed one', async () => {
        revokePairing.mockRejectedValueOnce(new Error('500'));
        const client = appLikeClient();
        renderHook(() => useApprovedPairings(true), { wrapper: wrapperOf(client) });
        await waitFor(() => expect(listPairings).toHaveBeenCalledTimes(1));
        const revoke = renderHook(() => useRevokePairing(), { wrapper: wrapperOf(client) });

        await act(async () => {
            await revoke.result.current.mutateAsync('p').catch(() => undefined);
        });

        await waitFor(() => expect(listPairings).toHaveBeenCalledTimes(2));
    });
});
