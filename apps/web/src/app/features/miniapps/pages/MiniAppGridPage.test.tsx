import '@testing-library/jest-dom';

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks, ME } from '../testing/v2Mocks';
import { MiniAppGridPage } from './MiniAppGridPage';

import type { DomainMiniApp } from '@chatic/runtime-react';

const mockV2 = makeV2Mocks(() => jest.fn());
const mockKept = { value: {} as unknown, set: jest.fn() };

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
        settings: {
            useConfigValue: () => mockKept.value,
            get: () => mockKept.value,
            set: (_key: string, value: unknown) => mockKept.set(value),
        },
        session: {
            useSessionSelection: () => mockV2.selection,
            useUidInCloud: (cloudId: string) => (cloudId ? `uid-${cloudId}` : null),
            useSessionIdentity: () => ({ userId: 'acct-1' }),
            useRuntimeProfile: () => ({ userName: 'Kim' }),
        },
        data: { useRuntimeRepositories: () => ({ cloud: mockV2.repo }) },
        avatar: {
            AvatarSource: ({
                avatar,
                children,
            }: {
                avatar?: { uploadId?: string };
                children: (src?: string) => unknown;
            }) => children(avatar?.uploadId && `blob:${avatar.uploadId}`),
            uploadedImageAddress: (...args: unknown[]) => mockV2.address(...args),
        },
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

const DOU = ['dou-raise', 'dou-closer-word', 'dou-sky'];
const OLD = miniApp('shop', { url: 'https://raise.apps.chatic.io/', addedBy: 'someone' });
const NEW = miniApp('lunch', { url: 'https://lunch.apps.chatic.io/', addedBy: ME });
const MY_OFF = miniApp('draft', { enabled: false, status: 'inactive', addedBy: ME });
const THEIR_OFF = miniApp('coupon', { enabled: false, status: 'inactive', addedBy: 'someone' });
const NO_UID = miniApp('plain', { url: 'https://plain.apps.chatic.io/' });

const tiles = () =>
    Array.from(document.querySelectorAll('[data-mini-app-id]')).map(node => node.getAttribute('data-mini-app-id'));
const tile = (id: string) => document.querySelector(`[data-mini-app-id="${id}"]`) as HTMLButtonElement;
const badgeOf = (id: string) => within(tile(id)).queryByTestId('mini-app-badge')?.textContent ?? null;

const favorites = () =>
    Array.from(document.querySelectorAll('[data-favorite-id]')).map(node => node.getAttribute('data-favorite-id'));

const show = async (apps: DomainMiniApp[]) => {
    mockV2.repo.listMiniApps.mockResolvedValue(apps);
    const view = renderAt(<MiniAppGridPage />, '/miniapps');
    await waitFor(() => expect(screen.queryByLabelText('miniApps.state.loading')).toBeNull());
    return view;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    mockKept.value = {};
});

describe('MiniAppGridPage — what is in the grid', () => {
    it('opens the search from the header, on the Default Cloud too', async () => {
        mockV2.selection = { selectedCloudId: null, selectedSiteId: 'p1' };
        renderAt(<MiniAppGridPage />, '/miniapps');

        fireEvent.click(screen.getByRole('button', { name: 'miniApps.search.entry' }));
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/search');
    });

    it('puts the DoU pages first with the DoU badge, then the cloud mini apps newest first', async () => {
        await show([OLD, NEW]);

        expect(tiles()).toEqual([...DOU, 'lunch', 'shop']);
        expect(DOU.map(badgeOf)).toEqual(['miniApps.badge.dou', 'miniApps.badge.dou', 'miniApps.badge.dou']);
    });

    it('marks only the mini apps I added, and none when the answer names nobody', async () => {
        await show([OLD, NEW, NO_UID]);

        expect(badgeOf('lunch')).toBe('miniApps.badge.mine');
        expect(badgeOf('shop')).toBeNull();
        expect(badgeOf('plain')).toBeNull();
    });

    it('shows a member the active mini apps and their own that are off, never another member’s', async () => {
        await show([OLD, MY_OFF, THEIR_OFF]);

        expect(tiles()).toEqual([...DOU, 'draft', 'shop']);
        expect(within(tile('draft')).getByText('miniApps.chip.private')).toBeTruthy();
    });

    it('shows the owner every mini app, with another member’s that is off not pressable', async () => {
        mockV2.owned = [{ id: 'c1', name: 'Team' }];
        mockV2.invited = [];
        await show([OLD, THEIR_OFF]);

        expect(tiles()).toEqual([...DOU, 'coupon', 'shop']);
        expect(tile('coupon')).toBeDisabled();
    });

    it('keeps the DoU pages and offers a retry when the list cannot be read', async () => {
        mockV2.repo.listMiniApps.mockRejectedValue(new Error('offline'));
        renderAt(<MiniAppGridPage />, '/miniapps');

        await waitFor(() => expect(screen.getByText('miniApps.state.loadFailed')).toBeTruthy());
        expect(tiles()).toEqual(DOU);
    });

    it('on the home cloud shows the DoU pages only, with no banner and no entry to my mini apps', async () => {
        mockV2.selection = { selectedCloudId: null, selectedSiteId: 'p1' };
        renderAt(<MiniAppGridPage />, '/miniapps');

        expect(tiles()).toEqual(DOU);
        expect(screen.queryByText('miniApps.banner.title')).toBeNull();
        expect(screen.queryByRole('button', { name: 'miniApps.mine.entry' })).toBeNull();
        expect(mockV2.repo.listMiniApps).not.toHaveBeenCalled();
    });
});

describe('MiniAppGridPage — a tile', () => {
    it('draws the registered name and its initial, and asks the mini app’s site for nothing', async () => {
        const fetched = jest.fn();
        const original = globalThis.fetch;
        globalThis.fetch = fetched as unknown as typeof fetch;
        await show([NEW]);

        expect(tile('lunch').textContent).toContain(NEW.name);
        expect(tile('lunch').querySelector('img')).toBeNull();
        expect(fetched).not.toHaveBeenCalled();
        globalThis.fetch = original;
    });
});

describe('MiniAppGridPage — pressing', () => {
    it('opens an active mini app straight away', async () => {
        await show([OLD]);

        fireEvent.click(tile('shop'));

        await waitFor(() => expect(mockV2.openSubWebView).toHaveBeenCalledTimes(1));
        expect(mockV2.openSubWebView.mock.calls[0][0].url).toBe(OLD.url);
    });

    it('opens a DoU page the way the lab does, by its app id', async () => {
        await show([]);

        fireEvent.click(tile('dou-raise'));

        await waitFor(() =>
            expect(mockV2.openSubWebView).toHaveBeenCalledWith({
                url: 'https://dou-raise.apps.chatic.io/',
                appId: 'dou-raise',
            })
        );
    });

    it('takes me to my mini apps when I press one of mine that is off, without opening it', async () => {
        await show([MY_OFF]);

        fireEvent.click(tile('draft'));

        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/manage');
        expect(mockV2.openSubWebView).not.toHaveBeenCalled();
    });

    it('shows every member the banner to registration and the entry to their own mini apps', async () => {
        await show([OLD]);

        fireEvent.click(screen.getByRole('button', { name: /miniApps\.banner\.title/ }));
        fireEvent.click(screen.getByRole('button', { name: 'miniApps.mine.entry' }));

        expect(mockV2.navigate.mock.calls.map(([to]) => to)).toEqual(['/miniapps/register', '/miniapps/manage']);
    });
});

describe('MiniAppGridPage — favorites', () => {
    it('draws them in the server’s order, without the ones I cannot see', async () => {
        mockV2.repo.listFavoriteMiniApps.mockResolvedValue(['gone', 'shop', 'coupon', 'lunch']);
        await show([OLD, NEW, THEIR_OFF]);

        await waitFor(() => expect(favorites()).toEqual(['shop', 'lunch']));
        expect(screen.queryByRole('button', { name: 'miniApps.favorites.more' })).toBeNull();
    });

    it('stops at seven and offers the rest', async () => {
        const apps = Array.from({ length: 8 }, (_unused, index) => miniApp(`app${index}`));
        mockV2.repo.listFavoriteMiniApps.mockResolvedValue(apps.map(app => app.id));
        await show(apps);

        await waitFor(() => expect(favorites()).toHaveLength(7));
        fireEvent.click(screen.getByRole('button', { name: 'miniApps.favorites.more' }));
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/favorites');
    });
});

describe('MiniAppGridPage — arranged on this device', () => {
    it('draws the kept order without the hidden ones, a newer mini app first', async () => {
        mockKept.value = { c1: { order: ['shop', ...DOU, 'lunch'], hidden: ['dou-sky', 'shop'] } };
        mockV2.repo.listFavoriteMiniApps.mockResolvedValue(['shop', 'lunch']);
        await show([OLD, NEW, NO_UID]);

        expect(tiles()).toEqual(['plain', 'dou-raise', 'dou-closer-word', 'lunch']);
        await waitFor(() => expect(favorites()).toEqual(['lunch']));
    });

    it('draws no favorites when they were turned off, and says so when everything is hidden', async () => {
        mockKept.value = { c1: { hidden: [...DOU, 'shop'], favoritesOff: true } };
        mockV2.repo.listFavoriteMiniApps.mockResolvedValue(['shop']);
        await show([OLD]);

        expect(favorites()).toEqual([]);
        expect(screen.getByText('miniApps.arrange.allHidden')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'miniApps.arrange.entry' }));
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/arrange');
    });

    it('forgets the old place of a favorite added again', async () => {
        mockKept.value = { c1: { favoriteOrder: ['lunch', 'shop'] } };
        mockV2.repo.changeFavoriteMiniApps.mockResolvedValue(['shop', 'lunch']);
        mockV2.repo.listFavoriteMiniApps.mockResolvedValue(['lunch']);
        await show([OLD, NEW]);
        await waitFor(() => expect(favorites()).toEqual(['lunch']));
        fireEvent.click(tile('shop'));
        await waitFor(() => expect(mockV2.openSubWebView).toHaveBeenCalled());
        await act(async () => mockV2.closed?.({ viewId: 'view-1', reason: 'user', favorite: true }));

        expect(mockKept.set).toHaveBeenCalledWith({ c1: expect.objectContaining({ favoriteOrder: ['lunch'] }) });
    });
});

describe('MiniAppGridPage — the icon', () => {
    it('draws the thumbnail, and the first character without one', async () => {
        await show([OLD, { ...NEW, uploadId: 'up-1' }]);

        expect(tile('lunch').querySelector('img')?.getAttribute('src')).toBe('blob:up-1');
        expect(tile('shop').querySelector('img')).toBeNull();
        expect(tile('shop').textContent).toContain(OLD.name.charAt(0));
    });
});

describe('MiniAppGridPage — the running mini app', () => {
    const openTile = async (id: string) => {
        fireEvent.click(tile(id));
        await waitFor(() => expect(mockV2.openSubWebView).toHaveBeenCalledTimes(1));
        return mockV2.openSubWebView.mock.calls[0][0];
    };
    const closeWith = (action?: string, viewId = 'view-1') =>
        act(async () => mockV2.closed?.({ viewId, reason: 'user', ...(action ? { action } : {}) }));

    it('tells the shell the name, and that it is mine only when I registered it', async () => {
        await show([OLD, NEW]);

        expect((await openTile('lunch')).miniApp).toEqual({
            name: NEW.name,
            mine: true,
            detail: true,
            favorite: false,
        });

        mockV2.openSubWebView.mockClear();
        expect((await openTile('shop')).miniApp).toEqual({ name: OLD.name, detail: true, favorite: false });
    });

    it('gives the shell the address of the thumbnail', async () => {
        mockV2.address.mockResolvedValue('https://bucket.example/up-1?signed=1');
        await show([{ ...NEW, uploadId: 'up-1' }]);

        expect((await openTile('lunch')).miniApp).toMatchObject({ icon: 'https://bucket.example/up-1?signed=1' });
        expect(mockV2.address).toHaveBeenCalledWith({ kind: 'upload', cid: 'c1', uploadId: 'up-1' });
    });

    it.each([
        ['it cannot be read', null],
        ['the shell would refuse its scheme', 'http://bucket.example/up-1'],
        ['the shell would refuse its length', `https://bucket.example/${'a'.repeat(2048)}`],
    ])('opens without a thumbnail when %s', async (_why, address) => {
        mockV2.address.mockResolvedValue(address);
        await show([{ ...NEW, uploadId: 'up-1' }]);

        expect((await openTile('lunch')).miniApp).not.toHaveProperty('icon');
    });

    it('opens without a thumbnail when its address takes over a second', async () => {
        mockV2.address.mockReturnValue(new Promise(() => undefined));
        await show([{ ...NEW, uploadId: 'up-1' }]);
        fireEvent.click(tile('lunch'));

        await waitFor(() => expect(mockV2.openSubWebView).toHaveBeenCalledTimes(1), { timeout: 2000 });
        expect(mockV2.openSubWebView.mock.calls[0][0].miniApp).not.toHaveProperty('icon');
    });

    it('says nothing of favorites to the shell, and draws none, when they cannot be read', async () => {
        mockV2.repo.listFavoriteMiniApps.mockRejectedValue(new Error('not a method'));
        await show([OLD]);

        expect((await openTile('shop')).miniApp).toEqual({ name: OLD.name, detail: true });
        expect(screen.queryByRole('list', { name: 'miniApps.favorites.title' })).toBeNull();
    });

    it('opens the details when the menu chose them, for anyone’s mini app', async () => {
        await show([OLD]);
        await openTile('shop');

        await closeWith('detail');

        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/detail/shop');
    });

    it('saves the favorite changed in the menu, and shows it on the tab', async () => {
        mockV2.repo.changeFavoriteMiniApps.mockResolvedValue(['shop']);
        await show([OLD]);
        await openTile('shop');

        await act(async () => mockV2.closed?.({ viewId: 'view-1', reason: 'user', favorite: true }));

        await waitFor(() => expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.favorites.added' }));
        expect(mockV2.repo.changeFavoriteMiniApps).toHaveBeenCalledWith('c1', 'add', ['shop']);
        expect(favorites()).toEqual(['shop']);
    });

    it('opens the edit screen when the menu chose edit', async () => {
        await show([NEW]);
        await openTile('lunch');

        await closeWith('edit');

        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/edit/lunch');
    });

    it('deletes without asking again when the menu chose delete', async () => {
        mockV2.repo.removeMiniApp.mockResolvedValue(undefined);
        await show([NEW]);
        await openTile('lunch');

        await closeWith('delete');

        await waitFor(() => expect(mockV2.repo.removeMiniApp).toHaveBeenCalledWith('lunch'));
        await waitFor(() => expect(tiles()).toEqual(DOU));
        expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.sheet.removed' });
    });

    it('says so when the delete is refused, and keeps the tile', async () => {
        mockV2.repo.removeMiniApp.mockRejectedValue(new Error('offline'));
        await show([NEW]);
        await openTile('lunch');

        await closeWith('delete');

        await waitFor(() =>
            expect(mockV2.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }))
        );
        expect(tiles()).toContain('lunch');
    });

    it('does nothing on a plain close, on another view, or for a mini app that is not mine', async () => {
        await show([OLD, NEW]);
        await openTile('shop');

        await closeWith('delete', 'view-9');
        await closeWith('delete');
        await closeWith('delete');

        expect(mockV2.repo.removeMiniApp).not.toHaveBeenCalled();
    });
});
