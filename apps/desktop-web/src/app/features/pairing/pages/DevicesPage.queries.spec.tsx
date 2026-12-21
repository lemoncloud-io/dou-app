import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SharedModule from '../../../shared';

const env = vi.hoisted(() => ({
    selectedCloudId: null as string | null,
    listDevices: vi.fn(),
    unlinkDevice: vi.fn(),
    listPairings: vi.fn(),
    revokePairing: vi.fn(),
}));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        connection: { RELAY_SLOT: 'relay', useSlotVerified: () => true },
        session: {
            useSessionAuth: () => ({ isAuthenticated: true }),
            useIsPairedSession: () => false,
            useSessionSelection: () => ({ selectedCloudId: env.selectedCloudId, selectedSiteId: null }),
            getRelaySessionUser: () => ({ userRole: 'user' }),
            deviceDisplayName: (d: { name?: string }) => d.name,
        },
        data: {
            useRuntimeRepositories: () => ({
                user: { listDevices: env.listDevices, unlinkDevice: env.unlinkDevice },
                pairing: { listPairings: env.listPairings, revokePairing: env.revokePairing },
            }),
        },
    })
);
vi.mock('../utils/devicePairing', () => ({
    isDevicePairingEnabled: () => true,
    canApprovePairing: () => true,
}));
vi.mock('../../../shared', async () => ({
    ...(await vi.importActual<typeof SharedModule>('../../../shared')),
    useCloudSessionCatalog: () => ({ clouds: [], isPendingClouds: false }),
}));

import '../../../../i18n';
import { DevicesPage } from './DevicesPage';

const appLikeClient = () => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: 1 } } });

const renderPage = (client: QueryClient) =>
    render(
        <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={['/account/devices']}>
                <Routes>
                    <Route path="/account/devices" element={<DevicesPage />} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>
    );

const OLD_PC = { id: 'other', name: 'Old PC', kind: 'desktop', presence: 'red', current: false };
const TAB = {
    pairingId: 'p-9',
    purpose: 'web',
    client: { name: 'Tab' },
    target: { type: 'relay' },
    status: 'approved',
    approvedAt: 1,
};

const confirmUnlink = async () => {
    const dialog = await screen.findByRole('alertdialog');
    await act(async () => {
        fireEvent.click(within(dialog).getByRole('button', { name: 'Unlink' }));
    });
};

describe('DevicesPage queries (desktop-web)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        env.selectedCloudId = null;
        env.listDevices.mockResolvedValue({ list: [], at: 0 });
        env.unlinkDevice.mockResolvedValue({ id: 'other', marked: true, closed: true });
        env.listPairings.mockResolvedValue({ list: [] });
        env.revokePairing.mockResolvedValue({ pairingId: 'p-9', status: 'revoked' });
    });

    afterEach(cleanup);

    it('keys the device list by a null cloud on the relay', async () => {
        const client = appLikeClient();
        renderPage(client);
        await waitFor(() => expect(env.listDevices).toHaveBeenCalledTimes(1));

        expect(
            client.getQueryCache().find({ queryKey: ['devices', 'list', { filters: { cloudId: null } }] })
        ).toBeTruthy();
    });

    it('keys the device list by the selected cloud', async () => {
        env.selectedCloudId = 'c1';
        const client = appLikeClient();
        renderPage(client);
        await waitFor(() => expect(env.listDevices).toHaveBeenCalledTimes(1));

        expect(
            client.getQueryCache().find({ queryKey: ['devices', 'list', { filters: { cloudId: 'c1' } }] })
        ).toBeTruthy();
    });

    it('reads both lists again every time the page is opened, despite the app-wide stale time', async () => {
        const client = appLikeClient();
        const first = renderPage(client);
        await screen.findByText('No devices.');
        first.unmount();

        renderPage(client);
        await waitFor(() => expect(env.listDevices).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(env.listPairings).toHaveBeenCalledTimes(2));
    });

    it('never retries the device list but lets the approved sign-ins take the app-wide retry, and reads both on focus', async () => {
        const client = appLikeClient();
        renderPage(client);
        await waitFor(() => expect(env.listPairings).toHaveBeenCalled());

        const options = (key: string[]) => client.getQueryCache().find({ queryKey: key, exact: false })?.options;
        expect(options(['devices', 'list'])?.retry).toBe(false);
        expect(options(['pairings', 'list'])?.retry).toBe(1);
        expect(options(['devices', 'list'])?.refetchOnWindowFocus).toBeUndefined();
        expect(options(['pairings', 'list'])?.refetchOnWindowFocus).toBeUndefined();
    });

    it('reads the device list again after an unlink, even a failed one', async () => {
        env.listDevices.mockResolvedValue({ list: [OLD_PC], at: 0 });
        env.unlinkDevice.mockRejectedValueOnce(new Error('500'));
        renderPage(appLikeClient());

        fireEvent.click(await screen.findByRole('button', { name: 'Unlink Old PC' }));
        await confirmUnlink();

        await waitFor(() => expect(env.unlinkDevice).toHaveBeenCalledWith('other'));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
        await waitFor(() => expect(env.listDevices).toHaveBeenCalledTimes(2));
    });

    it('reads the approved sign-ins again after a revoke, even a failed one', async () => {
        env.listPairings.mockResolvedValue({ list: [TAB] });
        env.revokePairing.mockRejectedValueOnce(new Error('500'));
        renderPage(appLikeClient());

        fireEvent.click(await screen.findByRole('button', { name: 'Unlink Tab' }));
        await confirmUnlink();

        await waitFor(() => expect(env.revokePairing).toHaveBeenCalledWith('p-9'));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
        await waitFor(() => expect(env.listPairings).toHaveBeenCalledTimes(2));
    });
});
