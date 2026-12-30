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
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

const show = async (apps: DomainMiniApp[]) => {
    mockV2.repo.listMiniApps.mockResolvedValue(apps);
    const view = renderAt(<MyMiniAppsPage />, '/miniapps/manage');
    await waitFor(() => expect(screen.queryByText('miniApps.state.loading')).toBeNull());
    return view;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
});

describe('MyMiniAppsPage', () => {
    it('lists only the mini apps I added, whatever their status', async () => {
        await show([THEIRS, MINE, MINE_HELD]);

        expect(rows()).toEqual(['lunch', 'coupon']);
    });

    it('opens the edit screen of the pressed one', async () => {
        await show([MINE]);
        fireEvent.click(document.querySelector('[data-mini-app-id="lunch"]') as HTMLElement);

        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/edit/lunch');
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
