import '@testing-library/jest-dom';

import { fireEvent, screen, waitFor } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks, ME } from '../testing/v2Mocks';
import { MyMiniAppsPage } from './MyMiniAppsPage';

import type { DomainMiniApp } from '@chatic/runtime-react';

const mockV2 = makeV2Mocks(() => jest.fn());

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, values?: Record<string, unknown>) => (values?.name ? `${key}:${values.name}` : key),
    }),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockV2.toast }),
}));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => mockV2.navigate,
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useSessionSelection: () => mockV2.selection,
            useUidInCloud: (cloudId: string) => (cloudId ? `uid-${cloudId}` : null),
        },
        data: { useRuntimeRepositories: () => ({ cloud: mockV2.repo }) },
    })
);
jest.mock('../../../hooks', () => ({ useInvitedClouds: () => ({ invitedClouds: mockV2.invited }) }));
jest.mock('../../../hooks/useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({ clouds: mockV2.owned, hasCloudCatalog: true }),
}));

const MINE = miniApp('lunch', { addedBy: ME });
const MINE_HELD = miniApp('coupon', { status: 'held', addedBy: ME });
const THEIRS = miniApp('shop', { addedBy: 'someone' });

const rows = () =>
    Array.from(document.querySelectorAll('[data-mini-app-id]')).map(node => node.getAttribute('data-mini-app-id'));
const refused = (code: string) => Object.assign(new Error('save refused'), { name: 'MiniAppSaveRefused', code });
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const nameField = () => screen.getByLabelText('miniApps.register.nameLabel') as HTMLInputElement;

const show = async (apps: DomainMiniApp[]) => {
    mockV2.repo.listMiniApps.mockResolvedValue(apps);
    const view = renderAt(<MyMiniAppsPage />, '/miniapps/manage');
    await waitFor(() => expect(screen.queryByText('miniApps.state.loading')).toBeNull());
    return view;
};

const edit = async (apps: DomainMiniApp[], id: string) => {
    await show(apps);
    fireEvent.click(document.querySelector(`[data-mini-app-id="${id}"]`) as HTMLElement);
    await waitFor(() => expect(nameField()).toBeTruthy());
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    mockV2.repo.updateMiniApp.mockImplementation(async (id: string) => miniApp(id, { addedBy: ME }));
    mockV2.repo.removeMiniApp.mockResolvedValue(undefined);
});

describe('MyMiniAppsPage', () => {
    it('lists only the mini apps I added, whatever their status', async () => {
        await show([THEIRS, MINE, MINE_HELD]);

        expect(rows()).toEqual(['lunch', 'coupon']);
    });

    it('lists only mine for the cloud owner too', async () => {
        mockV2.owned = [{ id: 'c1', name: 'Team' }];
        mockV2.invited = [];
        await show([THEIRS, MINE]);

        expect(rows()).toEqual(['lunch']);
    });

    it('points to registration when I have added none', async () => {
        await show([THEIRS]);

        fireEvent.click(button('miniApps.banner.title'));

        expect(screen.getByText('miniApps.mine.empty')).toBeTruthy();
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/register');
    });

    it('returns to the tab on the home cloud', async () => {
        mockV2.selection = { selectedCloudId: null, selectedSiteId: 'p1' };
        renderAt(<MyMiniAppsPage />, '/miniapps/manage');

        await waitFor(() => expect(screen.getByTestId('where').textContent).toBe('/miniapps'));
    });
});

describe('MyMiniAppsPage — editing', () => {
    it('locks the link and never sends it, sending only the changed name', async () => {
        await edit([MINE], 'lunch');

        const link = screen.getByLabelText('miniApps.register.urlLabel') as HTMLInputElement;
        expect(link).toBeDisabled();
        expect(screen.getByText('miniApps.edit.urlLocked')).toBeTruthy();

        fireEvent.change(nameField(), { target: { value: 'Lunch picker' } });
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(mockV2.repo.updateMiniApp).toHaveBeenCalledWith('lunch', { name: 'Lunch picker' }));
        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.sheet.saved' }));
    });

    it('sends nothing when nothing changed', async () => {
        await edit([MINE], 'lunch');
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.sheet.saved' }));
        expect(mockV2.repo.updateMiniApp).not.toHaveBeenCalled();
    });

    it('never sends the switch of a held mini app', async () => {
        await edit([MINE_HELD], 'coupon');

        expect(screen.getByRole('switch', { name: 'miniApps.sheet.visible' })).toBeDisabled();
        fireEvent.change(nameField(), { target: { value: 'Deals' } });
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(mockV2.repo.updateMiniApp).toHaveBeenCalledWith('coupon', { name: 'Deals' }));
    });

    it('shows the server’s refusal and keeps the sheet open', async () => {
        mockV2.repo.updateMiniApp.mockRejectedValue(refused('notAllowed'));
        await edit([MINE], 'lunch');
        fireEvent.change(nameField(), { target: { value: 'Lunch picker' } });
        fireEvent.click(button('miniApps.edit.save'));

        await waitFor(() => expect(screen.getByText('miniApps.error.notAllowed')).toBeTruthy());
        expect(nameField()).toBeTruthy();
    });
});

describe('MyMiniAppsPage — deleting', () => {
    it('asks first, naming the mini app, and deletes nothing on cancel', async () => {
        await edit([MINE], 'lunch');
        fireEvent.click(button('miniApps.sheet.remove'));

        expect(screen.getByText('miniApps.edit.remove.title:Lunch')).toBeTruthy();
        fireEvent.click(button('common.cancel'));

        expect(mockV2.repo.removeMiniApp).not.toHaveBeenCalled();
    });

    it('deletes on the answer, says so and takes the row away', async () => {
        await edit([MINE], 'lunch');
        fireEvent.click(button('miniApps.sheet.remove'));
        fireEvent.click(button('miniApps.edit.remove.confirm'));

        await waitFor(() => expect(mockV2.repo.removeMiniApp).toHaveBeenCalledWith('lunch'));
        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.sheet.removed' }));
        expect(rows()).toEqual([]);
    });

    it('says who may delete when the server refuses, and keeps the row', async () => {
        mockV2.repo.removeMiniApp.mockRejectedValue(refused('notAllowed'));
        await edit([MINE], 'lunch');
        fireEvent.click(button('miniApps.sheet.remove'));
        fireEvent.click(button('miniApps.edit.remove.confirm'));

        await waitFor(() =>
            expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.error.notAllowed', variant: 'destructive' })
        );
        expect(rows()).toEqual(['lunch']);
    });
});
