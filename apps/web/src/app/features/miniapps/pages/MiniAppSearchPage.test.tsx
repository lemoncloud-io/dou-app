import '@testing-library/jest-dom';

import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks, ME } from '../testing/v2Mocks';
import { MiniAppSearchPage } from './MiniAppSearchPage';

import type { DomainMiniApp } from '@chatic/runtime-react';

const mockRecent = { kept: [] as string[], set: jest.fn() };
const mockV2 = makeV2Mocks(() => jest.fn());

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, values?: Record<string, unknown>) => (values ? `${key}:${Object.values(values).join()}` : key),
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
        settings: {
            useConfigValue: () => mockRecent.kept,
            get: () => mockRecent.kept,
            set: (key: string, value: string[], options: unknown) => mockRecent.set(key, value, options),
        },
        session: {
            useSessionSelection: () => mockV2.selection,
            useUidInCloud: (cloudId: string) => (cloudId ? `uid-${cloudId}` : null),
            useSessionIdentity: () => ({ userId: 'acct-1' }),
            useRuntimeProfile: () => ({ userName: 'Kim' }),
        },
        data: { useRuntimeRepositories: () => ({ cloud: mockV2.repo }) },
        links: {
            subWebView: {
                onClosed: (listener: (closed: unknown) => void) => {
                    mockV2.closed = listener;
                    return () => undefined;
                },
            },
        },
        errors: { miniAppSaveProblemOf: () => null },
    })
);
jest.mock('../../../hooks', () => ({
    useInvitedClouds: () => ({ invitedClouds: mockV2.invited }),
    useActiveCloudPlaces: () => ({ places: [{ id: 'p1', name: 'Studio' }], isLoading: false }),
    useMyProfile: () => ({ profile: { nick: 'Kimmy' } }),
}));
jest.mock('../../../hooks/useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({ clouds: mockV2.owned, hasCloudCatalog: true }),
}));
jest.mock('../../../bridge/subWebView', () => ({
    openSubWebView: (...args: unknown[]) => mockV2.openSubWebView(...args),
}));
jest.mock('../../../utils/buildEnv', () => ({ isDevBuild: () => false }));

const KEY = 'ui.recentMiniAppSearches';
const LOCAL = { lane: 'local' };
const SHOP = miniApp('shop', { name: '동네 투표', url: 'https://shop.apps.chatic.io/', addedBy: 'someone' });
const LUNCH = miniApp('lunch', { name: '점심 투표', url: 'https://lunch.apps.chatic.io/', addedBy: ME });
const MY_OFF = miniApp('draft', { name: '투표 초안', enabled: false, status: 'inactive', addedBy: ME });
const THEIR_OFF = miniApp('coupon', { name: '투표 쿠폰', enabled: false, status: 'inactive', addedBy: 'someone' });

const tiles = () =>
    Array.from(document.querySelectorAll('[data-mini-app-id]')).map(node => node.getAttribute('data-mini-app-id'));
const tile = (id: string) => document.querySelector(`[data-mini-app-id="${id}"]`) as HTMLButtonElement;
const box = () => screen.getByRole('searchbox') as HTMLInputElement;
const type = (value: string) => fireEvent.change(box(), { target: { value } });

const show = async (apps: DomainMiniApp[], path = '/miniapps/search') => {
    mockV2.repo.listMiniApps.mockResolvedValue(apps);
    const view = renderAt(<MiniAppSearchPage />, path);
    await waitFor(() => expect(mockV2.repo.listMiniApps).toHaveBeenCalled());
    await act(async () => undefined);
    return view;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    mockRecent.kept = [];
});

describe('MiniAppSearchPage — results', () => {
    it('finds by name in the order of the tab, my own that are off included', async () => {
        await show([SHOP, LUNCH, MY_OFF, THEIR_OFF]);
        type('투표');

        expect(tiles()).toEqual(['draft', 'lunch', 'shop']);
        expect(screen.getByText('miniApps.search.count:3')).toBeInTheDocument();
    });

    it('finds DoU mini apps too, by the name they are drawn with', async () => {
        await show([SHOP]);
        type('sky45');

        expect(tiles()).toEqual(['dou-sky']);
    });

    it('says when nothing matches, and clearing goes back to an empty focused box', async () => {
        await show([SHOP]);
        type('꽃집');

        expect(screen.getByText('miniApps.search.empty.title:꽃집')).toBeInTheDocument();
        fireEvent.click(screen.getAllByRole('button', { name: 'miniApps.search.clear' })[1]);

        expect(box().value).toBe('');
        expect(box()).toHaveFocus();
        expect(screen.queryByText(/miniApps.search.empty.title/)).toBeNull();
    });

    it('does not say nothing matches while the list loads', async () => {
        mockV2.repo.listMiniApps.mockReturnValue(new Promise(() => undefined));
        renderAt(<MiniAppSearchPage />, '/miniapps/search');
        type('꽃집');

        expect(screen.getByLabelText('miniApps.state.loading')).toBeInTheDocument();
        expect(screen.queryByText(/miniApps.search.empty.title/)).toBeNull();
        expect(screen.queryByText(/miniApps.search.count/)).toBeNull();
    });

    it('offers a retry instead of no match when the list cannot be read', async () => {
        mockV2.repo.listMiniApps.mockRejectedValue(new Error('down'));
        renderAt(<MiniAppSearchPage />, '/miniapps/search');
        type('sky45');

        expect(await screen.findByText('miniApps.state.loadFailed')).toBeInTheDocument();
        expect(tiles()).toEqual(['dou-sky']);
        type('꽃집');
        expect(screen.queryByText(/miniApps.search.empty.title/)).toBeNull();

        mockV2.repo.listMiniApps.mockResolvedValue([{ ...SHOP, name: '꽃집' }]);
        fireEvent.click(screen.getByRole('button', { name: 'miniApps.state.retry' }));
        await waitFor(() => expect(tiles()).toEqual(['shop']));
    });

    it('opens a result as the tab does and keeps the keyword', async () => {
        await show([LUNCH]);
        type('점심');
        await act(async () => {
            fireEvent.click(tile('lunch'));
        });

        expect(mockV2.openSubWebView).toHaveBeenCalledTimes(1);
        expect(mockRecent.set).toHaveBeenCalledWith(KEY, ['점심'], LOCAL);
    });
});

describe('MiniAppSearchPage — recent searches', () => {
    it('keeps nothing while typing, and the keyword on Enter', async () => {
        mockRecent.kept = ['두유', 'Vote'];
        await show([]);
        type('vote');
        expect(mockRecent.set).not.toHaveBeenCalled();

        fireEvent.keyDown(box(), { key: 'Enter' });
        expect(mockRecent.set).toHaveBeenCalledWith(KEY, ['vote', '두유'], LOCAL);
    });

    it('does not keep a syllable still being composed', async () => {
        await show([]);
        type('투');
        fireEvent.keyDown(box(), { key: 'Enter', isComposing: true });

        expect(mockRecent.set).not.toHaveBeenCalled();
    });

    it('searches again by a kept keyword, and removes one or all', async () => {
        mockRecent.kept = ['투표', '두유'];
        await show([SHOP]);

        fireEvent.click(screen.getByRole('button', { name: 'miniApps.search.remove:두유' }));
        expect(mockRecent.set).toHaveBeenLastCalledWith(KEY, ['투표'], LOCAL);
        fireEvent.click(screen.getByRole('button', { name: 'miniApps.search.clearAll' }));
        expect(mockRecent.set).toHaveBeenLastCalledWith(KEY, [], LOCAL);

        fireEvent.click(screen.getByRole('button', { name: '투표' }));
        expect(box().value).toBe('투표');
        expect(tiles()).toEqual(['shop']);
    });

    it('draws nothing under the box when none is kept', async () => {
        await show([SHOP]);
        type('  ');

        expect(screen.queryByText('miniApps.search.recent')).toBeNull();
        expect(tiles()).toEqual([]);
    });
});
