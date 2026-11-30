import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { SubscriptionDetailPage } from './SubscriptionDetailPage';
import { usePlanCatalog, usePlanPrice } from '../hooks';
import { useClouds } from '../../../hooks/useCloudCatalog';
import { useMembershipInfo } from '../../../hooks/useMembership';
import { ROUTES } from '../../../routes/paths';
import { useRestoredSignal } from '../stores/useRestoredSignal';
import { WEB_SUBSCRIPTION_URL } from '../consts';
import type { SubscriptionSummary } from '../lib';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts && 'days' in opts ? `${key}:${opts.days}` : key),
        i18n: { language: 'ko' },
    }),
}));

let mockNative = true;
const mockStore = { kind: 'store', store: 'apple', openManagement: jest.fn() };
const mockWeb = { kind: 'web', open: jest.fn() };
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        get checkout() {
            return mockNative ? mockStore : mockWeb;
        },
    })
);

const navigateMock = jest.fn();
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigateMock,
}));
jest.mock('react-router-dom', () => ({
    Navigate: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div>,
}));
jest.mock('../hooks', () => ({ usePlanCatalog: jest.fn(), usePlanPrice: jest.fn() }));
jest.mock('../consts', () => ({
    WEB_SUBSCRIPTION_URL: { plans: 'https://web.example/subscription/plans', list: 'https://web.example/subscription' },
}));
jest.mock('../../../hooks/useCloudCatalog', () => ({ useClouds: jest.fn() }));
jest.mock('../../../hooks/useMembership', () => ({ useMembershipInfo: jest.fn() }));

const DAY = 86_400_000;
const NOW = 1_790_000_000_000;

const tier1 = { id: '#pro-tier-01', name: 'DoU Cloud 1', sort: 1, maxClouds: 1 };
const tier2 = { id: '#pro-tier-02', name: 'DoU Cloud 2', sort: 2, maxClouds: 2 };

interface Scene {
    summary: Partial<SubscriptionSummary>;
    membership?: Record<string, unknown>;
    clouds?: unknown[];
    price?: string;
    isOtherStore?: boolean;
}

const cloud = (id: string, plan?: 'drop') => ({
    id,
    name: id,
    status: 'active',
    state$: { provision: 'active', ...(plan && { plan }) },
});

const show = ({ summary, membership = {}, clouds = [], price = '₩17,600', isOtherStore = false }: Scene) => {
    const full: SubscriptionSummary = {
        state: 'active',
        isEntitled: true,
        hasLiveReceipt: true,
        productId: tier2.id,
        validUntil: NOW + 10 * DAY,
        ...summary,
    };
    (useMembershipInfo as jest.Mock).mockReturnValue({
        data: {
            platform: 'apple',
            validFrom: NOW - 20 * DAY,
            validUntil: full.validUntil,
            autoRenewing: true,
            ...membership,
        },
        isLoading: false,
    });
    (usePlanCatalog as jest.Mock).mockReturnValue({
        summary: full,
        currentPlan: tier2,
        pendingPlan: full.pendingProductId ? tier1 : undefined,
        isIOS: true,
        isOtherStore,
    });
    (usePlanPrice as jest.Mock).mockReturnValue(() => (mockNative ? price : undefined));
    (useClouds as jest.Mock).mockReturnValue({ data: { list: clouds } });
    return render(<SubscriptionDetailPage />);
};

const K = 'mypage.subscription';

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    mockNative = true;
    useRestoredSignal.setState({ lastState: undefined, restored: false });
});

afterEach(() => jest.restoreAllMocks());

describe('Subscription detail — scenarios', () => {
    it('sends someone with no subscription back to the list', () => {
        show({ summary: { state: 'none', isEntitled: false, hasLiveReceipt: false } });

        expect(screen.getByTestId('redirect')).toHaveTextContent(ROUTES.subscription.root);
    });

    it('active: reminds of the next charge, lists the next payment, and the banner opens the store', () => {
        show({ summary: {} });

        expect(screen.getByText(`${K}.banner.autoRenew.title`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.info.nextPayment`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.info.scheduledPrice`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.info.endsOn`)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: new RegExp(`${K}.banner.autoRenew.title`) }));
        expect(mockStore.openManagement).toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: `${K}.detail.changePlan` }));
        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.plans);
        expect(screen.getByText(`${K}.notice.upgradeImmediate`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.notice.downgradeNextRenewal`)).toBeInTheDocument();
    });

    it('scheduled cancellation: ending banner with a day countdown and the end date row', () => {
        show({ summary: { state: 'cancelScheduled', validUntil: NOW + 3 * DAY } });

        expect(screen.getByText(`${K}.banner.ending.title`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.banner.ending.chip:3`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.info.endsOn`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.info.nextPayment`)).not.toBeInTheDocument();
        expect(screen.getByText(`${K}.state.active`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.state.ending`)).toBeInTheDocument();
    });

    it('expired within the hold: promises the old clouds back and offers to subscribe again', () => {
        show({ summary: { state: 'expired', isEntitled: false, hasLiveReceipt: false, validUntil: NOW - 5 * DAY } });

        expect(screen.getByText(`${K}.banner.expired.description`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.info.expiredOn`)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: `${K}.detail.resubscribe` }));
        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.plans);
    });

    it('expired past the hold: no longer promises the old clouds', () => {
        show({ summary: { state: 'expired', isEntitled: false, hasLiveReceipt: false, validUntil: NOW - 40 * DAY } });

        expect(screen.getByText(`${K}.banner.expired.descriptionPastHold`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.banner.expired.description`)).not.toBeInTheDocument();
    });

    it('restored within the session: shows the restored note once', () => {
        act(() => useRestoredSignal.getState().observe('cancelScheduled'));
        show({ summary: {} });

        expect(screen.getByText(`${K}.banner.restored.title`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.banner.autoRenew.title`)).not.toBeInTheDocument();
    });

    it('blocked: the block banner, and no way to change plan', () => {
        show({ summary: { state: 'blocked', isEntitled: false, isAdminOverridden: true } });

        expect(screen.getByText(`${K}.banner.blocked.title`)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.changePlan` })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: `${K}.detail.manageInStore` })).toBeInTheDocument();
        expect(screen.getByText(`${K}.info.adminGrant`)).toBeInTheDocument();
    });

    it('queued downgrade over the allowance: the pending card asks to choose clouds', () => {
        show({ summary: { pendingProductId: tier1.id }, clouds: [cloud('a'), cloud('b')] });

        expect(screen.getByText(`${K}.detail.pendingTitle`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.state.scheduled`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.banner.autoRenew.title`)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: `${K}.detail.keepPick` }));
        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.keep);
    });

    it('queued downgrade with a choice already sent: offers to review it', () => {
        show({ summary: { pendingProductId: tier1.id }, clouds: [cloud('a'), cloud('b', 'drop')] });

        expect(screen.getByRole('button', { name: `${K}.detail.keepReview` })).toBeInTheDocument();
    });

    it('queued downgrade that already fits: nothing to choose', () => {
        show({ summary: { pendingProductId: tier1.id }, clouds: [cloud('a')] });

        expect(screen.queryByRole('button', { name: `${K}.detail.keepPick` })).not.toBeInTheDocument();
    });

    it('bought on the other store: says where to change it, and offers nothing that would open this store', () => {
        show({
            summary: { state: 'cancelScheduled', validUntil: NOW + 3 * DAY },
            membership: { platform: 'google' },
            isOtherStore: true,
        });

        expect(screen.getByText(`${K}.detail.otherStore`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.banner.ending.title`)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: new RegExp(`${K}.banner.ending.title`) })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.changePlan` })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageInStore` })).not.toBeInTheDocument();
        expect(screen.getByText(`${K}.notice.manageAt.google`)).toBeInTheDocument();
    });

    it('free trial: shows the days left', () => {
        show({ summary: { trialDaysLeft: 4 } });

        expect(screen.getByText(`${K}.trialRemaining:4`)).toBeInTheDocument();
    });

    it('browser, a running store subscription: no price, no banner, a note naming the store', () => {
        mockNative = false;
        show({ summary: {} });

        expect(screen.getByText(`${K}.detail.otherStore`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.banner.autoRenew.title`)).not.toBeInTheDocument();
        expect(screen.queryByText(`${K}.info.price`)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.changePlan` })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageInStore` })).not.toBeInTheDocument();
    });

    it('browser, a lapsed store subscription: offers to subscribe again, on the website', () => {
        mockNative = false;
        show({ summary: { state: 'expired', isEntitled: false, hasLiveReceipt: false, validUntil: NOW - DAY } });

        fireEvent.click(screen.getByRole('button', { name: `${K}.detail.resubscribe` }));
        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.plans);
        expect(screen.queryByRole('button', { name: `${K}.detail.manageOnWeb` })).not.toBeInTheDocument();
    });

    it('browser, a subscription the website bills: changes and manages it on the website', () => {
        mockNative = false;
        show({ summary: {}, membership: { platform: 'portone' } });

        fireEvent.click(screen.getByRole('button', { name: `${K}.detail.changePlan` }));
        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.plans);

        fireEvent.click(screen.getByRole('button', { name: `${K}.detail.manageOnWeb` }));
        expect(mockWeb.open).toHaveBeenCalledWith(WEB_SUBSCRIPTION_URL.list);
        expect(screen.getByText(`${K}.notice.manageAt.web`)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageInStore` })).not.toBeInTheDocument();
        expect(screen.queryByText(`${K}.notice.upgradeImmediate`)).not.toBeInTheDocument();
        expect(screen.queryByText(`${K}.notice.downgradeNextRenewal`)).not.toBeInTheDocument();
    });

    it('in the app, a subscription the website bills: says so, and links nowhere', () => {
        show({ summary: {}, membership: { platform: 'stripe' }, isOtherStore: true });

        expect(screen.getByText(`${K}.detail.webBilled`)).toBeInTheDocument();
        expect(
            screen.queryByRole('button', { name: new RegExp(`${K}.banner.autoRenew.title`) })
        ).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.changePlan` })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageInStore` })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageOnWeb` })).not.toBeInTheDocument();
        expect(mockStore.openManagement).not.toHaveBeenCalled();
        expect(mockWeb.open).not.toHaveBeenCalled();
        expect(screen.queryByText(`${K}.notice.manageAt.web`)).not.toBeInTheDocument();
        expect(screen.queryByText(new RegExp(`${K}.notice.manageAt`))).not.toBeInTheDocument();
        expect(screen.queryByText(`${K}.notice.upgradeImmediate`)).not.toBeInTheDocument();
        expect(screen.queryByText(`${K}.notice.title`)).not.toBeInTheDocument();
    });

    it('in the app, a lapsed subscription the website billed: offers to subscribe again in this store', () => {
        show({
            summary: { state: 'expired', isEntitled: false, hasLiveReceipt: false, validUntil: NOW - DAY },
            membership: { platform: 'portone' },
        });

        fireEvent.click(screen.getByRole('button', { name: `${K}.detail.resubscribe` }));
        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.plans);
        expect(screen.queryByText(`${K}.detail.webBilled`)).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageInStore` })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageOnWeb` })).not.toBeInTheDocument();
        expect(mockStore.openManagement).not.toHaveBeenCalled();
        expect(mockWeb.open).not.toHaveBeenCalled();
        expect(screen.queryByText(`${K}.notice.title`)).not.toBeInTheDocument();
    });

    it('in the app, a lapsed website subscription the relay still counts as running: says so, offers nothing', () => {
        show({
            summary: { state: 'expired', isEntitled: false, hasLiveReceipt: false, validUntil: NOW - DAY },
            membership: { platform: 'portone', status: 'pending' },
            isOtherStore: true,
        });

        expect(screen.getByText(`${K}.detail.webBilled`)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.resubscribe` })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: `${K}.detail.manageInStore` })).not.toBeInTheDocument();
    });
});
