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

    it('keys the device list by the relay cloud id when no cloud is selected', async () => {
        const client = appLikeClient();
        renderPage(client);
        await waitFor(() => expect(env.listDevices).toHaveBeenCalledTimes(1));

        expect(
            client.getQueryCache().find({ queryKey: ['devices', 'list', { filters: { cloudId: 'default' } }] })
        ).toBeTruthy();
    });

    it('keeps both lists from the first visit when the page is opened again, under the app-wide stale time', async () => {
        const client = appLikeClient();
        const first = renderPage(client);
        await screen.findByText('No devices.');
        first.unmount();

        renderPage(client);
        await screen.findByText('No devices.');

        expect(env.listDevices).toHaveBeenCalledTimes(1);
        expect(env.listPairings).toHaveBeenCalledTimes(1);
    });

    it('retries neither list and does not read them again on window focus', async () => {
        const client = appLikeClient();
        renderPage(client);
        await waitFor(() => expect(env.listPairings).toHaveBeenCalled());

        for (const key of [
            ['devices', 'list'],
            ['pairings', 'list'],
        ]) {
            const options = client.getQueryCache().find({ queryKey: key, exact: false })?.options;
            expect(options?.retry).toBe(false);
            expect(options?.refetchOnWindowFocus).toBe(false);
        }
    });

    it('does not read the device list again after a failed unlink', async () => {
        env.listDevices.mockResolvedValue({ list: [OLD_PC], at: 0 });
        env.unlinkDevice.mockRejectedValueOnce(new Error('500'));
        renderPage(appLikeClient());

        fireEvent.click(await screen.findByRole('button', { name: 'Unlink Old PC' }));
        await confirmUnlink();

        await waitFor(() => expect(env.unlinkDevice).toHaveBeenCalledWith('other'));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
        expect(env.listDevices).toHaveBeenCalledTimes(1);
    });

    it('does not read the approved sign-ins again after a failed revoke', async () => {
        env.listPairings.mockResolvedValue({ list: [TAB] });
        env.revokePairing.mockRejectedValueOnce(new Error('500'));
        renderPage(appLikeClient());

        fireEvent.click(await screen.findByRole('button', { name: 'Unlink Tab' }));
        await confirmUnlink();

        await waitFor(() => expect(env.revokePairing).toHaveBeenCalledWith('p-9'));
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
        expect(env.listPairings).toHaveBeenCalledTimes(1);
    });
});
