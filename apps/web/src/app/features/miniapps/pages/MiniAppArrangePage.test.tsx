import '@testing-library/jest-dom';

import { act, fireEvent, screen, within } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { makeV2Mocks } from '../testing/v2Mocks';
import { MiniAppArrangePage } from './MiniAppArrangePage';

const mockV2 = makeV2Mocks(() => jest.fn());
const mockBack = jest.fn();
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
jest.mock('../../../navigation/useScreenBack', () => ({ useScreenBack: () => mockBack }));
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

const DOU = ['dou-raise', 'dou-closer-word', 'dou-sky'];
const idsIn = (list: string) =>
    Array.from(screen.queryByRole('list', { name: list })?.querySelectorAll('[data-mini-app-id]') ?? []).map(node =>
        node.getAttribute('data-mini-app-id')
    );
const all = () => idsIn('miniApps.all').filter(id => !DOU.includes(id as string));
const hidden = () => idsIn('miniApps.arrange.hidden');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const undo = () => act(() => mockV2.toast.mock.calls.at(-1)[0].action.props.onClick());
const saved = () => mockKept.set.mock.calls.at(-1);

const open = async (state?: unknown) => {
    mockV2.repo.listMiniApps.mockResolvedValue([miniApp('shop'), miniApp('lunch'), miniApp('poll')]);
    renderAt(<MiniAppArrangePage />, '/miniapps/arrange', { route: '/miniapps/arrange', state });
    await screen.findByRole('list', { name: 'miniApps.all' });
    await act(async () => undefined);
};

beforeEach(() => {
    jest.clearAllMocks();
    mockV2.reset();
    mockKept.value = {};
});

describe('MiniAppArrangePage', () => {
    it('hides one, and saves only on Done', async () => {
        await open();
        expect(all()).toEqual(['poll', 'lunch', 'shop']);
        press('miniApps.arrange.hide:Lunch');

        expect(all()).toEqual(['poll', 'shop']);
        expect(hidden()).toEqual(['lunch']);
        expect(mockKept.set).not.toHaveBeenCalled();

        press('miniApps.arrange.done');
        expect(saved()).toEqual([
            'ui.miniAppArrangement',
            { c1: expect.objectContaining({ hidden: ['lunch'], order: undefined }) },
            { lane: 'local' },
        ]);
        expect(mockBack).toHaveBeenCalledTimes(1);
    });

    it('puts one shown again last, and Undo puts it back among the hidden', async () => {
        mockKept.value = { c1: { hidden: ['lunch', 'poll'] }, c2: { hidden: ['x'] } };
        await open();
        press('miniApps.arrange.unhide:Poll');
        expect(all()).toEqual(['shop', 'poll']);

        undo();
        expect(all()).toEqual(['shop']);
        expect(hidden()).toEqual(['lunch', 'poll']);

        press('miniApps.arrange.unhide:Lunch');
        press('miniApps.arrange.done');
        expect(saved()?.[1]).toMatchObject({ c1: { hidden: ['poll'] }, c2: { hidden: ['x'] } });
        expect(saved()?.[1].c1.order.at(-1)).toBe('lunch');
    });

    it('has no hidden section with nothing hidden, and says so when everything is', async () => {
        await open();
        expect(screen.queryByText('miniApps.arrange.hidden')).toBeNull();

        for (const mark of screen.getAllByRole('button', { name: /arrange\.hide:/ })) fireEvent.click(mark);
        expect(screen.getByText('miniApps.arrange.allHidden')).toBeInTheDocument();
    });

    it('turns the favorites off, leaving out the hidden ones while on', async () => {
        mockV2.repo.listFavoriteMiniApps.mockResolvedValue(['poll', 'shop']);
        await open();
        const favorites = await screen.findByRole('list', { name: 'miniApps.favorites.title' });
        expect(within(favorites).getAllByRole('listitem')).toHaveLength(2);
        press('miniApps.arrange.hide:Poll');
        expect(within(favorites).getAllByRole('listitem')).toHaveLength(1);

        fireEvent.click(screen.getByRole('switch'));
        expect(screen.getByText('miniApps.arrange.favoritesOff')).toBeInTheDocument();
        press('miniApps.arrange.done');
        expect(saved()?.[1].c1).toMatchObject({ favoritesOff: true, hidden: ['poll'] });
    });

    it('asks before dropping a change, and leaves at once when it was undone', async () => {
        await open();
        press('miniApps.arrange.hide:Poll');
        press('common.back');
        expect(mockBack).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole('button', { name: 'miniApps.favorites.stay' }));

        undo();
        press('common.back');
        expect(mockBack).toHaveBeenCalledTimes(1);
        expect(mockKept.set).not.toHaveBeenCalled();
    });

    it('opens the details with the changes kept in the history, and starts from them', async () => {
        await open({ arranging: { c1: { hidden: ['shop'] } } });
        expect(hidden()).toEqual(['shop']);
        fireEvent.click(document.querySelector('[data-mini-app-id="poll"]') as HTMLElement);
        expect(mockV2.navigate).toHaveBeenCalledWith('/miniapps/detail/poll');

        mockV2.navigate.mockClear();
        fireEvent.click(document.querySelector('[data-mini-app-id="dou-sky"]') as HTMLElement);
        expect(mockV2.navigate).not.toHaveBeenCalled();
    });

    it('does not take over changes made in another cloud', async () => {
        await open({ arranging: { c2: { hidden: ['shop'] } } });

        expect(hidden()).toEqual([]);
    });

    it('offers no Done when the list cannot be read', async () => {
        mockV2.repo.listMiniApps.mockRejectedValue(new Error('offline'));
        renderAt(<MiniAppArrangePage />, '/miniapps/arrange', { route: '/miniapps/arrange' });

        await screen.findByText('miniApps.state.loadFailed');
        expect(screen.queryByRole('button', { name: 'miniApps.arrange.done' })).toBeNull();
    });
});
