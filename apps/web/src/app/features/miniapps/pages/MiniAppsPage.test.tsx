import '@testing-library/jest-dom';

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { miniApp, renderAt } from '../testing/setup';
import { MiniAppsPage } from './MiniAppsPage';

import { logger } from '@chatic/logger';
import { MiniAppMetaUnreachable } from '@chatic/mini-app-host';
import type { DomainMiniApp } from '@chatic/runtime-react';

const ICON_SOURCE = 'data:image/png;base64,iVBORw0KGgo=';

const mockOpenSubWebView = jest.fn();
const mockToast = jest.fn();
const mockNavigate = jest.fn();
let mockSelection = { selectedCloudId: 'c1', selectedSiteId: 'p1' };
let mockPlaceName = 'Studio';
let mockNick: string | undefined = 'Kimmy';
let mockUserName = 'Kim';
let mockOwned: { id: string; name?: string }[] = [];
let mockInvited: { id: string; name?: string }[] = [];
let mockClosedHandler: ((closed: unknown) => void) | undefined;
const mockRepo = {
    listMiniApps: jest.fn(),
    addMiniApp: jest.fn(),
    updateMiniApp: jest.fn(),
    removeMiniApp: jest.fn(),
};

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, values?: Record<string, unknown>) => (values?.name ? `${key}:${values.name}` : key),
    }),
}));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: mockToast }),
}));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => mockNavigate,
}));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            useSessionSelection: () => mockSelection,
            useUidInCloud: (cloudId: string) => (cloudId ? `uid-${cloudId}` : null),
            useSessionIdentity: () => ({ userId: 'acct-1' }),
            useRuntimeProfile: () => ({ userName: mockUserName }),
        },
        data: { useRuntimeRepositories: () => ({ cloud: mockRepo }) },
        links: {
            subWebView: {
                onClosed: (listener: (closed: unknown) => void) => {
                    mockClosedHandler = listener;
                    return () => {
                        if (mockClosedHandler === listener) mockClosedHandler = undefined;
                    };
                },
            },
        },
    })
);
jest.mock('../../../hooks', () => ({
    useInvitedClouds: () => ({ invitedClouds: mockInvited }),
    useActiveCloudPlaces: () => ({ places: [{ id: 'p1', name: mockPlaceName }], isLoading: false }),
    useMyProfile: () => ({ profile: { nick: mockNick } }),
}));
jest.mock('../../../hooks/useCloudCatalog', () => ({
    useCloudSessionCatalog: () => ({ clouds: mockOwned, hasCloudCatalog: true }),
}));
jest.mock('../../../bridge/subWebView', () => ({
    openSubWebView: (...args: unknown[]) => mockOpenSubWebView(...args),
}));
jest.mock('../../../utils/buildEnv', () => ({ isDevBuild: () => false }));
const mockReadMeta = jest.fn();
const mockReadIcon = jest.fn();
jest.mock('../utils/miniAppMeta', () => ({
    ...jest.requireActual('../utils/miniAppMeta'),
    readMiniAppMeta: (...args: unknown[]) => mockReadMeta(...args),
    readMiniAppIcon: (...args: unknown[]) => mockReadIcon(...args),
}));

const HUB = 'https://apps.chatic.io/';
const ON = miniApp('shop');
const REVIEWED = miniApp('raise', { url: 'https://raise.apps.chatic.io/' });
const OFF = miniApp('lunch', { enabled: false, status: 'inactive' });
const HELD = miniApp('coupon', { status: 'held' });

const DOU_TILES = [
    { id: 'dou-raise', name: 'mypage.lab.inAppPages.enhanceDou.title', host: 'dou-raise.apps.chatic.io' },
    { id: 'dou-closer-word', name: 'mypage.lab.inAppPages.closerWord.title', host: 'dou-closer-word.apps.chatic.io' },
    { id: 'dou-sky', name: 'mypage.lab.inAppPages.sky45.title', host: 'dou-sky.apps.chatic.io' },
];

const row = (name: string) => screen.queryByRole('button', { name: new RegExp(`${name}`) });
const listed = () =>
    Array.from(document.querySelectorAll('[data-mini-app-id]')).map(node => node.getAttribute('data-mini-app-id'));

const show = async (apps: DomainMiniApp[]) => {
    mockRepo.listMiniApps.mockResolvedValue(apps);
    const view = renderAt(<MiniAppsPage />, '/miniapps');
    await waitFor(() => expect(screen.queryByLabelText('miniApps.state.loading')).toBeNull());
    return view;
};

const asOwner = () => {
    mockOwned = [{ id: 'c1', name: 'Team' }];
    mockInvited = [];
};

beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    mockSelection = { selectedCloudId: 'c1', selectedSiteId: 'p1' };
    mockPlaceName = 'Studio';
    mockNick = 'Kimmy';
    mockUserName = 'Kim';
    mockOwned = [];
    mockInvited = [{ id: 'c1', name: 'Team' }];
    mockClosedHandler = undefined;
    mockReadMeta.mockRejectedValue(new MiniAppMetaUnreachable('Failed to fetch'));
    mockReadIcon.mockResolvedValue(ICON_SOURCE);
    let views = 0;
    mockOpenSubWebView.mockImplementation(async () => ({ via: 'subWebView', viewId: `view-${++views}` }));
});

describe('MiniAppsPage — who sees what', () => {
    it("shows a member the cloud's active mini apps only, without chips or the manage button", async () => {
        await show([ON, OFF, HELD, REVIEWED]);

        expect(listed()).toEqual(['shop', 'raise']);
        expect(screen.queryByText('miniApps.chip.inactive')).toBeNull();
        expect(screen.queryByRole('button', { name: 'miniApps.manage' })).toBeNull();
        expect(mockRepo.listMiniApps).toHaveBeenCalledWith('c1');
    });

    it('shows the owner every mini app in the relay order, the hidden ones marked off or on hold', async () => {
        asOwner();
        await show([ON, OFF, HELD]);

        expect(listed()).toEqual(['shop', 'lunch', 'coupon']);
        expect(within(row('Lunch') as HTMLElement).getByText('miniApps.chip.inactive')).toBeTruthy();
        expect(within(row('Coupon') as HTMLElement).getByText('miniApps.chip.held')).toBeTruthy();
        expect(within(row('Shop') as HTMLElement).queryByText(/miniApps\.chip/)).toBeNull();
        expect(screen.getByText('miniApps.ownerNote')).toBeTruthy();
    });

    it('takes the owner to the management screen from the header', async () => {
        asOwner();
        await show([ON]);

        fireEvent.click(screen.getByRole('button', { name: 'miniApps.manage' }));

        expect(mockNavigate).toHaveBeenCalledWith('/miniapps/manage');
    });
});

describe('MiniAppsPage — pressing a row', () => {
    it('logs a mini app that could not be opened, by its trust and not its address', async () => {
        const report = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
        const failure = new Error('bridge');
        mockOpenSubWebView.mockRejectedValue(failure);
        await show([REVIEWED]);

        fireEvent.click(row('Raise') as HTMLElement);

        await waitFor(() => expect(report).toHaveBeenCalled());
        expect(report.mock.calls).toEqual([
            ['router.mini_app_open_failed', expect.any(String), { error: failure, data: { trust: 'reviewed' } }],
        ]);
        report.mockRestore();
    });

    it('opens an active mini app', async () => {
        await show([REVIEWED]);

        fireEvent.click(row('Raise') as HTMLElement);

        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));
        expect(mockOpenSubWebView.mock.calls[0][0].url).toBe('https://raise.apps.chatic.io/');
    });

    it.each([
        ['off', OFF, 'Lunch'],
        ['on hold', HELD, 'Coupon'],
    ])("opens the owner's sheet for a mini app that is %s, and opens nothing", async (_label, app, name) => {
        asOwner();
        await show([app]);

        fireEvent.click(row(name) as HTMLElement);

        expect(await screen.findByText('miniApps.sheet.editTitle')).toBeTruthy();
        expect(screen.getByLabelText('miniApps.sheet.nameLabel')).toHaveProperty('value', name);
        expect(mockOpenSubWebView).not.toHaveBeenCalled();
    });
});

describe('MiniAppsPage — the hub', () => {
    it("hands the hub DoU's own mini apps, then the active ones only", async () => {
        asOwner();
        await show([ON, OFF, HELD, REVIEWED]);

        fireEvent.click(screen.getByRole('button', { name: /miniApps\.hub\.title/ }));

        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));
        const { url, params } = mockOpenSubWebView.mock.calls[0][0];
        expect(url).toBe(HUB);
        expect(params.miniApps).toEqual([
            ...DOU_TILES,
            { id: 'shop', name: 'Shop', host: 'shop.example' },
            { id: 'raise', name: 'Raise', host: 'raise.apps.chatic.io' },
        ]);
    });

    it('opens the mini app the hub hands back only when it is in the active list', async () => {
        asOwner();
        await show([REVIEWED, OFF]);
        fireEvent.click(screen.getByRole('button', { name: /miniApps\.hub\.title/ }));
        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));

        act(() =>
            mockClosedHandler?.({ viewId: 'view-1', reason: 'page', result: { action: 'openMiniApp', id: 'lunch' } })
        );
        expect(mockOpenSubWebView).toHaveBeenCalledTimes(1);
        expect(screen.queryByText(/miniApps\.consent\.title/)).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /miniApps\.hub\.title/ }));
        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(2));
        act(() =>
            mockClosedHandler?.({ viewId: 'view-2', reason: 'page', result: { action: 'openMiniApp', id: 'raise' } })
        );
        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(3));
        expect(mockOpenSubWebView.mock.calls[2][0].url).toBe('https://raise.apps.chatic.io/');
    });

    it("sends the owner to the management screen's add sheet when the hub asks to add one", async () => {
        asOwner();
        await show([ON]);
        fireEvent.click(screen.getByRole('button', { name: /miniApps\.hub\.title/ }));
        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));

        act(() =>
            mockClosedHandler?.({ viewId: 'view-1', reason: 'page', result: { action: 'openMiniAppLinkSettings' } })
        );

        expect(mockNavigate).toHaveBeenCalledWith('/miniapps/manage', { state: { add: true } });
    });
});

describe("MiniAppsPage — DoU's own mini apps in the hub", () => {
    const openHub = async () => {
        fireEvent.click(await screen.findByRole('button', { name: /miniApps\.hub\.title/ }));
        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));
        return mockOpenSubWebView.mock.calls[0][0].params;
    };
    const pick = (id: string) =>
        act(() => mockClosedHandler?.({ viewId: 'view-1', reason: 'page', result: { action: 'openMiniApp', id } }));

    it('opens the one the hub hands back by its app id, without asking', async () => {
        await show([ON]);
        await openHub();
        pick('dou-raise');

        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(2));
        expect(mockOpenSubWebView.mock.calls[1][0]).toEqual({
            url: 'https://dou-raise.apps.chatic.io/',
            appId: 'dou-raise',
        });
    });

    it('says so when it cannot be opened', async () => {
        const report = jest.spyOn(logger, 'error').mockImplementation(() => undefined);
        await show([ON]);
        await openHub();
        mockOpenSubWebView.mockRejectedValueOnce(new Error('bridge'));
        pick('dou-sky');

        await waitFor(() =>
            expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive' }))
        );
        report.mockRestore();
    });

    it('offers them on the Default Cloud, which has no mini apps of its own', async () => {
        mockSelection = { selectedCloudId: 'default', selectedSiteId: 'p1' };
        renderAt(<MiniAppsPage />, '/miniapps');

        const params = await openHub();
        expect(params).toMatchObject({
            cloud: { id: 'default', name: 'cloudSessionSheet.douHome' },
            user: { id: 'uid-default', isOwner: false },
            miniApps: DOU_TILES,
        });
        expect(mockRepo.listMiniApps).not.toHaveBeenCalled();

        pick('dou-closer-word');
        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(2));
        expect(mockOpenSubWebView.mock.calls[1][0].appId).toBe('dou-closer-word');
    });

    it('stands in for a user without a name and leaves out a place without one, which the hub refuses', async () => {
        mockNick = undefined;
        mockUserName = 'Unknown';
        mockPlaceName = ' ';
        await show([ON]);

        const params = await openHub();
        expect(params.user.name).toBe('miniApps.hub.guest');
        expect(params.place ?? null).toBeNull();
    });

    it('opens nothing once another cloud is open', async () => {
        const view = await show([ON]);
        await openHub();

        mockSelection = { selectedCloudId: 'default', selectedSiteId: 'p1' };
        view.rerenderWith(<MiniAppsPage />);
        pick('dou-raise');

        expect(mockOpenSubWebView).toHaveBeenCalledTimes(1);
    });
});

describe('MiniAppsPage — the first open of a site DoU does not run', () => {
    it('asks first, naming the mini app, and remembers the yes for the account and host', async () => {
        await show([ON]);

        fireEvent.click(row('Shop') as HTMLElement);

        expect(await screen.findByText('miniApps.consent.title:Shop')).toBeTruthy();
        expect(screen.getByText('miniApps.consent.body')).toBeTruthy();
        expect(mockOpenSubWebView).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'miniApps.consent.open' }));

        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));
        expect(window.localStorage.getItem('dou.miniAppConsent.acct-1.shop.example')).toBe('1');
    });

    it('does not ask again for a host already agreed to', async () => {
        window.localStorage.setItem('dou.miniAppConsent.acct-1.shop.example', '1');
        await show([ON]);

        fireEvent.click(row('Shop') as HTMLElement);

        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));
        expect(screen.queryByText('miniApps.consent.title:Shop')).toBeNull();
    });

    it("drops a waiting question, and the previous cloud's rows, when the cloud changes", async () => {
        mockInvited = [
            { id: 'c1', name: 'Team' },
            { id: 'c2', name: 'Other' },
        ];
        mockRepo.listMiniApps.mockImplementation(async (cloudId: string) =>
            cloudId === 'c1' ? [ON] : [miniApp('poll')]
        );
        const view = renderAt(<MiniAppsPage />, '/miniapps');
        fireEvent.click(await screen.findByRole('button', { name: /Shop/ }));
        expect(await screen.findByText('miniApps.consent.title:Shop')).toBeTruthy();

        mockSelection = { selectedCloudId: 'c2', selectedSiteId: 'p2' };
        view.rerenderWith(<MiniAppsPage />);

        expect(listed()).not.toContain('shop');
        await waitFor(() => expect(screen.queryByText('miniApps.consent.title:Shop')).toBeNull());
        expect(await screen.findByRole('button', { name: /Poll/ })).toBeTruthy();
        expect(mockOpenSubWebView).not.toHaveBeenCalled();
    });
});

describe('MiniAppsPage — states', () => {
    it('shows two placeholder rows while the list loads', async () => {
        mockRepo.listMiniApps.mockReturnValue(new Promise(() => undefined));
        renderAt(<MiniAppsPage />, '/miniapps');

        const loading = await screen.findByLabelText('miniApps.state.loading');
        expect(loading.querySelectorAll('li')).toHaveLength(2);
    });

    it('says the list could not be read, and reads it again on retry', async () => {
        mockRepo.listMiniApps.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([ON]);
        renderAt(<MiniAppsPage />, '/miniapps');

        fireEvent.click(await screen.findByRole('button', { name: 'miniApps.state.retry' }));

        expect(await screen.findByRole('button', { name: /Shop/ })).toBeTruthy();
        expect(mockRepo.listMiniApps).toHaveBeenCalledTimes(2);
    });

    it('tells a member of an empty cloud that its owner adds them', async () => {
        await show([OFF]);

        expect(screen.getByText('miniApps.state.emptyMember.title')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'miniApps.add' })).toBeNull();
    });

    it('offers the owner of an empty cloud to add the first one', async () => {
        asOwner();
        await show([]);

        expect(screen.getByText('miniApps.state.emptyOwner.title')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'miniApps.add' }));
        expect(await screen.findByText('miniApps.sheet.addTitle')).toBeTruthy();
    });

    it("shows the Default Cloud a member's empty list, and asks the relay nothing", async () => {
        mockSelection = { selectedCloudId: 'default', selectedSiteId: 'p1' };
        renderAt(<MiniAppsPage />, '/miniapps');

        expect(await screen.findByText('miniApps.state.emptyMember.title')).toBeTruthy();
        expect(mockRepo.listMiniApps).not.toHaveBeenCalled();
    });
});

describe('MiniAppsPage — switching clouds', () => {
    beforeEach(() => {
        mockOwned = [
            { id: 'c1', name: 'Team' },
            { id: 'c2', name: 'Other' },
        ];
        mockInvited = [];
        mockRepo.listMiniApps.mockImplementation(async (cloudId: string) => (cloudId === 'c1' ? [OFF] : []));
    });

    it("closes an open sheet, so it cannot save into the previous cloud's list", async () => {
        const view = renderAt(<MiniAppsPage />, '/miniapps');
        fireEvent.click(await screen.findByRole('button', { name: /Lunch/ }));
        expect(await screen.findByText('miniApps.sheet.editTitle')).toBeTruthy();

        mockSelection = { selectedCloudId: 'c2', selectedSiteId: 'p2' };
        view.rerenderWith(<MiniAppsPage />);

        await waitFor(() => expect(screen.queryByLabelText('miniApps.sheet.nameLabel')).toBeNull());
    });

    it('ignores what a hub opened in the previous cloud hands back', async () => {
        mockRepo.listMiniApps.mockImplementation(async (cloudId: string) => (cloudId === 'c1' ? [REVIEWED] : []));
        const view = renderAt(<MiniAppsPage />, '/miniapps');
        await screen.findByRole('button', { name: /Raise/ });
        fireEvent.click(screen.getByRole('button', { name: /miniApps\.hub\.title/ }));
        await waitFor(() => expect(mockOpenSubWebView).toHaveBeenCalledTimes(1));

        mockSelection = { selectedCloudId: 'c2', selectedSiteId: 'p2' };
        view.rerenderWith(<MiniAppsPage />);
        act(() =>
            mockClosedHandler?.({ viewId: 'view-1', reason: 'page', result: { action: 'openMiniApp', id: 'raise' } })
        );
        act(() =>
            mockClosedHandler?.({ viewId: 'view-1', reason: 'page', result: { action: 'openMiniAppLinkSettings' } })
        );

        expect(mockOpenSubWebView).toHaveBeenCalledTimes(1);
        expect(mockNavigate).not.toHaveBeenCalled();
    });
});

describe('MiniAppsPage — the meta card', () => {
    const META = {
        name: 'DoU Shop',
        description: 'Order lunch together.',
        icon: 'https://shop.example/icon.png',
        permissions: ['share', 'user'],
    };
    const KEY = 'dou.miniAppMeta.c1/shop';

    it("shows the page's name, description, checked icon and what it uses, and still the host", async () => {
        mockReadMeta.mockResolvedValue(META);
        await show([ON]);

        await waitFor(() => expect((row('DoU Shop') as HTMLElement)?.querySelector('img')).toBeTruthy());
        const card = row('DoU Shop') as HTMLElement;
        expect(within(card).getByText('Order lunch together.')).toBeTruthy();
        expect(within(card).getByText('shop.example')).toBeTruthy();
        expect(card.querySelector('img')?.getAttribute('src')).toBe(ICON_SOURCE);
        expect(within(card).getByTestId('mini-app-capabilities').textContent).toBe('miniApps.capability.label');
        expect(mockReadMeta).toHaveBeenCalledWith('https://shop.example/');
        expect(mockReadIcon).toHaveBeenCalledWith('https://shop.example/icon.png', 'https://shop.example/');
        expect(JSON.parse(window.localStorage.getItem(KEY) as string)).toMatchObject({
            url: 'https://shop.example/',
            meta: META,
        });
    });

    it('draws the tile when the icon fails its checks', async () => {
        mockReadMeta.mockResolvedValue(META);
        mockReadIcon.mockResolvedValue(null);
        await show([ON]);

        await waitFor(() => expect(mockReadIcon).toHaveBeenCalled());
        expect((row('DoU Shop') as HTMLElement).querySelector('img')).toBeNull();
    });

    it('keeps the registered name, its initial and the host when the page cannot be read, and waits before asking again', async () => {
        await show([ON]);

        await waitFor(() => expect(window.localStorage.getItem(KEY)).not.toBeNull());
        const card = row('Shop') as HTMLElement;
        expect(within(card).getByText('shop.example')).toBeTruthy();
        expect(card.querySelector('img')).toBeNull();
        expect(within(card).queryByTestId('mini-app-capabilities')).toBeNull();
        expect(JSON.parse(window.localStorage.getItem(KEY) as string)).toMatchObject({ meta: null });
    });

    it('shows what it kept from an earlier read at once, and keeps it when the new read fails', async () => {
        window.localStorage.setItem(KEY, JSON.stringify({ url: 'https://shop.example/', meta: META, readAt: 0 }));
        await show([ON]);

        expect(screen.getByText('DoU Shop')).toBeTruthy();
        await waitFor(() => expect(mockReadMeta).toHaveBeenCalled());
        expect(screen.getByText('DoU Shop')).toBeTruthy();
        await waitFor(() => expect(JSON.parse(window.localStorage.getItem(KEY) as string).readAt).toBeGreaterThan(0));
        expect(JSON.parse(window.localStorage.getItem(KEY) as string).meta).toEqual(META);
    });

    it('does not read again while what it kept is under an hour old', async () => {
        window.localStorage.setItem(
            KEY,
            JSON.stringify({ url: 'https://shop.example/', meta: META, readAt: Date.now() })
        );
        await show([ON]);

        expect(screen.getByText('DoU Shop')).toBeTruthy();
        expect(mockReadMeta).not.toHaveBeenCalled();
    });

    it('ignores what it kept for an address the mini app no longer has', async () => {
        window.localStorage.setItem(
            KEY,
            JSON.stringify({ url: 'https://old.example/', meta: META, readAt: Date.now() })
        );
        await show([ON]);

        expect(screen.queryByText('DoU Shop')).toBeNull();
        expect(row('Shop')).toBeTruthy();
    });

    it('checks kept values again before showing them', async () => {
        window.localStorage.setItem(
            KEY,
            JSON.stringify({
                url: 'https://shop.example/',
                meta: { name: 'n'.repeat(101), icon: 'https://evil.example/i.png', permissions: ['camera'] },
                readAt: Date.now(),
            })
        );
        await show([ON]);

        const card = row('Shop') as HTMLElement;
        expect(card.querySelector('img')).toBeNull();
        expect(within(card).queryByTestId('mini-app-capabilities')).toBeNull();
        expect(mockReadIcon).not.toHaveBeenCalled();
    });

    it('falls back to the initial when the icon does not load', async () => {
        mockReadMeta.mockResolvedValue(META);
        await show([ON]);
        const image = await waitFor(() => {
            const found = (row('DoU Shop') as HTMLElement | null)?.querySelector('img');
            expect(found).toBeTruthy();
            return found as HTMLImageElement;
        });

        fireEvent.error(image);

        expect((row('DoU Shop') as HTMLElement).querySelector('img')).toBeNull();
    });

    it("reads nothing for the owner's off and held mini apps, which keep their registered names", async () => {
        asOwner();
        mockReadMeta.mockResolvedValue(META);
        await show([OFF, HELD]);

        expect(row('Lunch')).toBeTruthy();
        expect(row('Coupon')).toBeTruthy();
        expect(mockReadMeta).not.toHaveBeenCalled();
    });

    it("forgets what it kept for a mini app no longer in the cloud's list", async () => {
        window.localStorage.setItem('dou.miniAppMeta.c1/gone', JSON.stringify({ url: 'x', meta: null, readAt: 0 }));
        window.localStorage.setItem('dou.miniAppMeta.c1.x/shop', JSON.stringify({ url: 'x', meta: null, readAt: 0 }));
        window.localStorage.setItem('dou.miniAppMeta.c2/other', JSON.stringify({ url: 'x', meta: null, readAt: 0 }));
        await show([ON]);

        await waitFor(() => expect(window.localStorage.getItem('dou.miniAppMeta.c1/gone')).toBeNull());
        expect(window.localStorage.getItem('dou.miniAppMeta.c1.x/shop')).not.toBeNull();
        expect(window.localStorage.getItem('dou.miniAppMeta.c2/other')).not.toBeNull();
    });
});
