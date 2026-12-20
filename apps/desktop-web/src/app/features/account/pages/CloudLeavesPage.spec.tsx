import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18next from 'i18next';

const toast = vi.hoisted(() => vi.fn());
vi.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ toast }));

const switchCloud = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('../../../shared/hooks/useCloudSwitchFlow', () => ({
    useCloudSwitchFlow: () => ({ switchCloud, isSwitching: false }),
}));

const membership = vi.hoisted(() => ({ isOwner: true, lift: vi.fn() }));
vi.mock('../../../shared/hooks/useCloudMembership', async () => ({
    ...(await vi.importActual<object>('../../../shared/hooks/useCloudMembership')),
    useIsActiveCloudOwner: () => membership.isOwner,
    useCloudMembership: () => ({ lift: membership.lift, leave: vi.fn(), remove: vi.fn(), isPending: false }),
}));

const listCloudLeaves = vi.hoisted(() => vi.fn());
const selectedCloud = vi.hoisted(() => ({ id: 'c9' }));
vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: { useSessionSelection: () => ({ selectedCloudId: selectedCloud.id }) },
        data: { useRuntimeRepositories: () => ({ cloud: { listCloudLeaves } }) },
    })
);

vi.mock('../../../shared/hooks/useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({ clouds: [{ id: 'c9', name: 'Acme' }] }),
}));

import '../../../../i18n';

import { canLift, CloudLeavesPage } from './CloudLeavesPage';

const DAY = Date.UTC(2026, 11, 17);
const rows = [
    { userId: 'u-banned', status: 'banned', leftAt: DAY, leftBy: 'owner', user$: { id: 'u-banned', name: 'Raine' } },
    { userId: 'u-left', status: 'leaved', leftAt: DAY, leftBy: 'u-left', user$: { id: 'u-left', name: 'Aiden' } },
    {
        userId: 'u-back',
        status: 'banned',
        leftAt: DAY,
        leftBy: 'owner',
        rejoinedAt: DAY,
        rejoinedVia: 'lift',
        user$: { id: 'u-back', name: 'Steve' },
    },
];

const renderAt = () =>
    render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
            <MemoryRouter initialEntries={['/account/clouds/c9/leaves']}>
                <Routes>
                    <Route path="/account/clouds/:cloudId/leaves" element={<CloudLeavesPage />} />
                </Routes>
            </MemoryRouter>
        </QueryClientProvider>
    );

const liftButtons = () => screen.queryAllByRole('button', { name: i18next.t('cloud.leaves.lift') });

describe('canLift', () => {
    it('lets back in only someone removed who has not come back', () => {
        expect(canLift({ status: 'banned' })).toBe(true);
        expect(canLift({ status: 'leaved' })).toBe(false);
        expect(canLift({ status: 'banned', rejoinedAt: DAY })).toBe(false);
    });
});

describe('CloudLeavesPage', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        selectedCloud.id = 'c9';
        membership.isOwner = true;
        listCloudLeaves.mockResolvedValue(rows);
    });

    it('lists who left, and offers the lift on the removed person who is still out', async () => {
        renderAt();

        expect(await screen.findByText('Raine')).toBeTruthy();
        expect(screen.getByText('Aiden')).toBeTruthy();
        expect(screen.getByText('Steve')).toBeTruthy();
        expect(liftButtons()).toHaveLength(1);
    });

    it('lifts the restriction and reads the list again', async () => {
        membership.lift.mockResolvedValue({ userId: 'u-banned', status: 'banned', rejoinedVia: 'lift' });
        renderAt();
        fireEvent.click((await screen.findAllByRole('button', { name: i18next.t('cloud.leaves.lift') }))[0]);

        await waitFor(() => expect(membership.lift).toHaveBeenCalledWith('c9', 'u-banned'));
        await waitFor(() => expect(listCloudLeaves).toHaveBeenCalledTimes(2));
        expect(toast).toHaveBeenCalledWith({ description: i18next.t('cloud.leaves.lifted', { name: 'Raine' }) });
    });

    it('says why a lift failed and keeps the row', async () => {
        membership.lift.mockRejectedValue(new Error('503 UNAVAILABLE - relay not confirmed'));
        renderAt();
        fireEvent.click((await screen.findAllByRole('button', { name: i18next.t('cloud.leaves.lift') }))[0]);

        await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' })));
        expect(screen.getByText('Raine')).toBeTruthy();
    });

    it('says why the list could not be read and offers a retry', async () => {
        listCloudLeaves.mockRejectedValue(new Error('400 INVALID - not supported'));
        renderAt();

        expect((await screen.findByRole('alert')).textContent).toBe(i18next.t('cloud.membership.cause.unsupported'));
        expect(screen.getByRole('button', { name: i18next.t('cloud.leaves.retry') })).toBeTruthy();
    });

    it('asks to switch first when the cloud is not the open one, and reads nothing', () => {
        selectedCloud.id = 'other';
        renderAt();

        expect(screen.getByText(i18next.t('cloud.leaves.switchHint'))).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: i18next.t('cloud.places.switch') }));
        expect(switchCloud).toHaveBeenCalledWith('c9');
        expect(listCloudLeaves).not.toHaveBeenCalled();
    });

    it('reads nothing for someone who is not the owner', () => {
        membership.isOwner = false;
        renderAt();

        expect(screen.getByText(i18next.t('cloud.leaves.ownerOnly'))).toBeTruthy();
        expect(listCloudLeaves).not.toHaveBeenCalled();
    });
});
