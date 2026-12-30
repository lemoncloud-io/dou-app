import '@testing-library/jest-dom';

import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks } from '../testing/v2Mocks';
import { MiniAppFavoritesPage } from './MiniAppFavoritesPage';

const mockV2 = makeV2Mocks(() => jest.fn());
const mockKept = { value: {} as unknown, set: jest.fn() };

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, values?: Record<string, unknown>) => (values?.name ? `${key}:${values.name}` : key),
    }),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockV2.toast, dismiss: () => undefined }),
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
            set: (key: string, value: unknown, options: unknown) => {
                mockKept.value = value;
                mockKept.set(key, value, options);
            },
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

const APPS = [miniApp('shop'), miniApp('lunch'), miniApp('poll', { url: 'https://poll.apps.chatic.io/' })];
const shown = () =>
    Array.from(document.querySelectorAll('[data-mini-app-id]')).map(node => node.getAttribute('data-mini-app-id'));
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const open = async (ids: string[]) => {
    mockV2.repo.listMiniApps.mockResolvedValue(APPS);
    mockV2.repo.listFavoriteMiniApps.mockResolvedValue(ids);
    renderAt(<MiniAppFavoritesPage />, '/miniapps/favorites', { route: '/miniapps/favorites' });
    await screen.findByText(ids.length ? 'miniApps.count' : 'miniApps.favorites.empty');
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    mockKept.value = {};
});

describe('MiniAppFavoritesPage', () => {
    it('lists them in the server’s order and opens one on a press', async () => {
        await open(['poll', 'gone', 'shop']);

        expect(shown()).toEqual(['poll', 'shop']);
        fireEvent.click(document.querySelector('[data-mini-app-id="poll"]') as HTMLElement);
        await waitFor(() => expect(mockV2.openSubWebView).toHaveBeenCalledTimes(1));
        expect(mockV2.openSubWebView.mock.calls[0][0].miniApp).toMatchObject({ favorite: true });
    });

    it('says there are none, with nothing to edit', async () => {
        await open([]);

        expect(screen.queryByRole('button', { name: 'miniApps.favorites.edit' })).toBeNull();
    });

    it('takes out on Done, all at once', async () => {
        mockV2.repo.changeFavoriteMiniApps.mockResolvedValue(['lunch']);
        await open(['poll', 'lunch', 'shop']);

        press('miniApps.favorites.edit');
        press('miniApps.favorites.takeOut:Poll');
        press('miniApps.favorites.takeOut:Shop');
        expect(shown()).toEqual(['lunch']);
        expect(mockV2.repo.changeFavoriteMiniApps).not.toHaveBeenCalled();

        press('miniApps.favorites.done');
        await screen.findByRole('button', { name: 'miniApps.favorites.edit' });
        expect(mockV2.repo.changeFavoriteMiniApps).toHaveBeenCalledWith('c1', 'remove', ['poll', 'shop']);
        expect(shown()).toEqual(['lunch']);
    });

    it('puts one back with Undo, and then Done sends nothing', async () => {
        await open(['poll', 'shop']);
        press('miniApps.favorites.edit');
        press('miniApps.favorites.takeOut:Poll');

        const { action } = mockV2.toast.mock.calls[0][0];
        act(() => action.props.onClick());

        await waitFor(() => expect(shown()).toEqual(['poll', 'shop']));
        press('miniApps.favorites.done');
        expect(await screen.findByRole('button', { name: 'miniApps.favorites.edit' })).toBeEnabled();
        expect(mockV2.repo.changeFavoriteMiniApps).not.toHaveBeenCalled();
    });

    it('stays in editing with the choices kept when the save fails', async () => {
        mockV2.repo.changeFavoriteMiniApps.mockRejectedValue(new Error('offline'));
        await open(['poll', 'shop']);
        press('miniApps.favorites.edit');
        press('miniApps.favorites.takeOut:Poll');
        press('miniApps.favorites.done');

        await waitFor(() =>
            expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.favorites.failed', variant: 'destructive' })
        );
        await waitFor(() => expect(screen.getByRole('button', { name: 'miniApps.favorites.done' })).toBeEnabled());
        expect(shown()).toEqual(['shop']);
    });

    it('asks before dropping what was taken out, and just stops editing when nothing was', async () => {
        await open(['poll', 'shop']);
        press('miniApps.favorites.edit');
        press('common.back');
        expect(screen.getByRole('button', { name: 'miniApps.favorites.edit' })).toBeEnabled();
        expect(mockV2.navigate).not.toHaveBeenCalled();

        press('miniApps.favorites.edit');
        press('miniApps.favorites.takeOut:Poll');
        press('common.back');
        fireEvent.click(await screen.findByRole('button', { name: 'miniApps.register.leave.leave' }));

        await waitFor(() => expect(shown()).toEqual(['poll', 'shop']));
        expect(mockV2.repo.changeFavoriteMiniApps).not.toHaveBeenCalled();
    });

    it('draws the order kept on this device, a newer favorite first and a hidden one left out', async () => {
        mockKept.value = { c1: { favoriteOrder: ['lunch', 'shop'], hidden: ['shop'] } };
        await open(['shop', 'poll', 'lunch']);

        expect(shown()).toEqual(['poll', 'lunch']);
    });

    it('keeps the order of this device while one is taken out', async () => {
        mockKept.value = { c1: { favoriteOrder: ['lunch', 'shop', 'poll'] } };
        mockV2.repo.changeFavoriteMiniApps.mockResolvedValue(['shop', 'poll']);
        await open(['shop', 'poll', 'lunch']);
        expect(shown()).toEqual(['lunch', 'shop', 'poll']);

        press('miniApps.favorites.edit');
        press('miniApps.favorites.takeOut:Lunch');
        press('miniApps.favorites.done');
        await screen.findByRole('button', { name: 'miniApps.favorites.edit' });

        expect(shown()).toEqual(['shop', 'poll']);
        expect(mockKept.set).not.toHaveBeenCalled();
    });
});
