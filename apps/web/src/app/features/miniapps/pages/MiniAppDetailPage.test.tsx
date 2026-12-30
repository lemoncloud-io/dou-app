import '@testing-library/jest-dom';

import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks, ME } from '../testing/v2Mocks';
import { MiniAppDetailPage } from './MiniAppDetailPage';

import type { DomainMiniApp } from '@chatic/runtime-react';

const mockProfiles = new Map<string, unknown>();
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

jest.mock('../../../hooks/useSenderProfiles', () => ({ useSenderProfiles: () => mockProfiles }));

const SHOP = miniApp('shop', {
    addedBy: 'someone',
    addedByName: 'account-name',
    addedInPlace: 'p9',
    createdAt: new Date(2026, 11, 3, 12).getTime(),
    summary: 'Buy together',
    description: 'First line\nSecond line',
    coverUploadId: 'cover-1',
});
const MINE = miniApp('lunch', { url: 'https://lunch.apps.chatic.io/', addedBy: ME });

const open = async (apps: DomainMiniApp[], id: string) => {
    mockV2.repo.listMiniApps.mockResolvedValue(apps);
    renderAt(<MiniAppDetailPage />, `/miniapps/detail/${id}`, { route: '/miniapps/detail/:id' });
    await waitFor(() => expect(screen.queryByText('miniApps.state.loading')).toBeNull());
};
const heart = () => screen.findByRole('button', { name: 'miniApps.favorites.toggle' });

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    mockProfiles.clear();
});

describe('MiniAppDetailPage — what it shows', () => {
    it('shows the cover, both descriptions, the date and the registrant’s name in that place', async () => {
        mockProfiles.set('p9@someone', { nick: 'Sunny' });
        await open([SHOP], 'shop');

        expect(screen.getByRole('heading', { name: 'Shop' })).toBeInTheDocument();
        expect(document.querySelector('img[src="blob:cover-1"]')).not.toBeNull();
        expect(screen.getByText('Buy together')).toBeInTheDocument();
        expect(screen.getByText(/First line\s+Second line/)).toBeInTheDocument();
        expect(screen.getByText('2026.12.03')).toBeInTheDocument();
        expect(screen.getByText('Sunny')).toBeInTheDocument();
        expect(screen.queryByText('miniApps.badge.mine')).toBeNull();
    });

    it('falls back to the account’s name, and never shows a stand-in', async () => {
        mockProfiles.set('p9@someone', { nick: ' ' });
        await open([SHOP, miniApp('ghost', { addedBy: 'someone', addedByName: 'Unknown' })], 'shop');

        expect(screen.getByText('account-name')).toBeInTheDocument();
    });

    it('leaves out every part the mini app has no value for', async () => {
        await open([miniApp('plain', { addedByName: 'Unknown' })], 'plain');

        expect(document.querySelector('img')).toBeNull();
        expect(screen.queryByText('miniApps.detail.registeredOn')).toBeNull();
        expect(screen.queryByText('miniApps.detail.registeredBy')).toBeNull();
        expect(screen.queryByText('miniApps.detail.about')).toBeNull();
    });

    it('marks mine as public or private, with the note only while private', async () => {
        await open([MINE], 'lunch');

        expect(screen.getByText('miniApps.badge.mine')).toBeInTheDocument();
        expect(screen.getByText('miniApps.visibility.public')).toBeInTheDocument();
        expect(screen.queryByRole('note')).toBeNull();
    });

    it('says a private one is mine alone to see, and cannot start it', async () => {
        await open([{ ...MINE, enabled: false, status: 'inactive' }], 'lunch');

        expect(screen.getByRole('note')).toHaveTextContent('miniApps.detail.onlyMe');
        expect(screen.getByText('miniApps.chip.private')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'miniApps.detail.start' })).toBeDisabled();
    });

    it('cannot start one an admin holds', async () => {
        await open([{ ...MINE, status: 'held' }], 'lunch');

        expect(screen.getByRole('button', { name: 'miniApps.detail.start' })).toBeDisabled();
    });

    it('goes to the tab for an id the list does not have', async () => {
        await open([MINE], 'gone');

        expect(screen.getByTestId('where')).toHaveTextContent('/miniapps');
        expect(screen.queryByRole('button', { name: 'miniApps.detail.start' })).toBeNull();
    });
});

describe('MiniAppDetailPage — what it does', () => {
    it('starts the mini app, and stays when its menu asks for these details', async () => {
        await open([MINE], 'lunch');
        await heart();

        fireEvent.click(screen.getByRole('button', { name: 'miniApps.detail.start' }));
        await waitFor(() => expect(mockV2.openSubWebView).toHaveBeenCalledTimes(1));
        await act(async () => mockV2.closed?.({ viewId: 'view-1', reason: 'user', action: 'detail' }));

        expect(mockV2.navigate).not.toHaveBeenCalled();
    });

    it('turns the heart at once and keeps it when the server agrees', async () => {
        let answer: (ids: string[]) => void = () => undefined;
        mockV2.repo.changeFavoriteMiniApps.mockReturnValue(new Promise(resolve => (answer = resolve)));
        await open([MINE], 'lunch');

        fireEvent.click(await heart());
        await waitFor(async () => expect(await heart()).toHaveAttribute('aria-pressed', 'true'));
        expect(await heart()).toBeDisabled();

        await act(async () => answer(['lunch']));
        expect(await heart()).toHaveAttribute('aria-pressed', 'true');
        expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.favorites.added' });
    });

    it('turns the heart back and says so when the save fails', async () => {
        mockV2.repo.listFavoriteMiniApps.mockResolvedValue(['lunch']);
        mockV2.repo.changeFavoriteMiniApps.mockRejectedValue(new Error('offline'));
        await open([MINE], 'lunch');

        fireEvent.click(await heart());

        await waitFor(() =>
            expect(mockV2.toast).toHaveBeenCalledWith({ title: 'miniApps.favorites.failed', variant: 'destructive' })
        );
        expect(await heart()).toHaveAttribute('aria-pressed', 'true');
    });

    it('draws no heart when the favorites cannot be read', async () => {
        mockV2.repo.listFavoriteMiniApps.mockRejectedValue(new Error('not a method'));
        await open([MINE], 'lunch');

        expect(screen.queryByRole('button', { name: 'miniApps.favorites.toggle' })).toBeNull();
        expect(screen.getByRole('button', { name: 'miniApps.detail.start' })).toBeEnabled();
    });
});
