import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { AddCloudFlowHost } from './AddCloudFlowHost';
import { useCloudQuota, usePlanCatalog } from '../hooks';
import { useAddCloudRequest } from '../../../stores/useAddCloudRequest';
import { ROUTES } from '../../../routes/paths';

let mockLanguage = 'en';
jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        i18n: { language: mockLanguage },
        t: (key: string, opts?: Record<string, unknown>) =>
            opts && 'to' in opts
                ? `${key}:${opts.from}>${opts.to}${'max' in opts ? `/${opts.max}` : ''}`
                : opts && 'max' in opts
                  ? `${key}:${opts.max}`
                  : opts && 'name' in opts
                    ? `${key}:${opts.name}`
                    : key,
    }),
}));
jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() },
}));

const navigateMock = jest.fn();
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigateMock,
}));
const toastMock = jest.fn();
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({
    useToast: () => ({ toast: toastMock }),
}));
const addCloudMock = jest.fn();
const recheckMock = jest.fn();
const refreshQuotaMock = jest.fn();
jest.mock('../hooks', () => ({
    useAddCloud: () => addCloudMock,
    useCloudSetupRecheck: (enabled: boolean) => recheckMock(enabled),
    useRefreshCloudQuota: () => refreshQuotaMock,
    useNewCloudSetup: (id?: string) => ({ cloud: id ? ownedCloud : undefined, retry: retryMock }),
    useCloudQuota: jest.fn(),
    usePlanCatalog: jest.fn(),
}));

const saveNameMock = jest.fn();
jest.mock('../../../hooks', () => ({ useUpdateCloudProfile: () => ({ mutateAsync: saveNameMock }) }));
const retryMock = jest.fn();
let ownedCloud: Record<string, unknown> | undefined;
const switchCloudMock = jest.fn();
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: { useSwitchCloudSession: () => ({ switchCloud: switchCloudMock, isPending: false }) },
    })
);
jest.mock('../../home/components/CreatePlaceDialog', () => ({
    CreatePlaceDialog: ({ open }: { open: boolean }) => (open ? <div>create-place-dialog</div> : null),
}));

const tier = (sort: number) => ({ id: `#pro-tier-0${sort}`, name: `Pro ${sort}`, sort, maxClouds: sort });
const tiers = [1, 2, 3, 4, 5].map(tier);

const open = (quota: Record<string, unknown>, currentPlan = tier(5), sellablePlans: unknown[] = tiers) => {
    (useCloudQuota as jest.Mock).mockReturnValue({ used: 0, limit: null, isLoading: false, ...quota });
    (usePlanCatalog as jest.Mock).mockReturnValue({ currentPlan, catalogPlans: tiers, sellablePlans });
    const view = render(<AddCloudFlowHost />);
    act(() => useAddCloudRequest.getState().requestAddCloud());
    return view;
};

beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockLanguage = 'en';
    ownedCloud = undefined;
    addCloudMock.mockResolvedValue({ id: 'CL9', status: 'reserved' });
    saveNameMock.mockImplementation(async ({ name }: { name: string }) => ({ id: 'CL9', name }));
    retryMock.mockResolvedValue({ id: 'CL9', status: 'reserved' });
    switchCloudMock.mockResolvedValue(undefined);
    act(() => useAddCloudRequest.getState().closeAddCloud());
});

afterEach(() => {
    act(() => jest.runOnlyPendingTimers());
    jest.useRealTimers();
});

const press = async (name: string) => {
    await act(async () => {
        fireEvent.click(screen.getByRole('button', { name }));
    });
    act(() => {
        jest.advanceTimersByTime(300);
    });
};

const becomes = (view: ReturnType<typeof render>, cloud: Record<string, unknown>) => {
    ownedCloud = cloud;
    view.rerender(<AddCloudFlowHost />);
};

const openReady = async () => {
    const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
    await press('addCloud.create');
    becomes(view, { id: 'CL9', status: 'active', name: 'cloud-9' });
    return view;
};

describe('AddCloudFlowHost — the plan on the confirm step', () => {
    it.each([
        ['en', 'Pro 3'],
        ['ko', 'Pro 3 (ko)'],
    ])('is named in the reader’s language (%s)', (language, shown) => {
        mockLanguage = language;
        open({ used: 1, limit: 3, canAdd: true }, { ...tier(3), name: 'Pro 3 (ko)', nameEn: 'Pro 3' } as never);

        expect(screen.getByText(shown)).toBeInTheDocument();
    });
});

describe('AddCloudFlowHost — a used-up allowance', () => {
    it('states the ceiling at the top tier and leads to the subscription list', () => {
        open({ used: 5, limit: 5, canAdd: false, reason: 'limitReached' });

        expect(screen.getByText('addAccount.limitDialog.topTitle:5')).toBeInTheDocument();
        expect(screen.getByText('addAccount.limitDialog.topDescription')).toBeInTheDocument();
        expect(screen.getByText('common.cancel')).toBeInTheDocument();

        fireEvent.click(screen.getByText('addAccount.limitDialog.manageSubscription'));

        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.root);
        expect(useAddCloudRequest.getState().isOpen).toBe(false);
    });

    it('still offers a plan change below the top tier', () => {
        open({ used: 2, limit: 2, canAdd: false, reason: 'limitReached' }, tier(2));

        expect(screen.getByText('addAccount.limitDialog.title')).toBeInTheDocument();
        expect(screen.queryByText('addAccount.limitDialog.manageSubscription')).not.toBeInTheDocument();

        fireEvent.click(screen.getByText('addAccount.limitDialog.changePlan'));

        expect(navigateMock).toHaveBeenCalledWith(ROUTES.subscription.plans);
    });

    it('offers a plan change off-native too, where nothing is sellable — the ceiling is the catalog’s', () => {
        open({ used: 1, limit: 1, canAdd: false, reason: 'limitReached' }, tier(1), []);

        expect(screen.getByText('addAccount.limitDialog.changePlan')).toBeInTheDocument();
        expect(screen.queryByText('addAccount.limitDialog.topTitle:1')).not.toBeInTheDocument();
    });

    it('closes on cancel without going anywhere', () => {
        open({ used: 5, limit: 5, canAdd: false, reason: 'limitReached' });

        fireEvent.click(screen.getByText('common.cancel'));

        expect(navigateMock).not.toHaveBeenCalled();
        expect(useAddCloudRequest.getState().isOpen).toBe(false);
    });
});

describe('AddCloudFlowHost — confirming before the cloud is made', () => {
    it('shows the plan, the count change and the setup time, and asks nothing of the server yet', () => {
        open({ used: 1, limit: 3, canAdd: true }, tier(3));

        expect(screen.getByText('addCloud.confirmTitle')).toBeInTheDocument();
        expect(screen.getByText('Pro 3')).toBeInTheDocument();
        expect(screen.getByText('addCloud.countChangeOfMax:1>2/3')).toBeInTheDocument();
        expect(screen.getByText('addCloud.timeValue')).toBeInTheDocument();
        expect(addCloudMock).not.toHaveBeenCalled();
    });

    it('asks the server once on the button, with no name and no toast', async () => {
        open({ used: 1, limit: 3, canAdd: true }, tier(3));

        await press('addCloud.create');

        expect(addCloudMock).toHaveBeenCalledTimes(1);
        expect(addCloudMock).toHaveBeenCalledWith();
        expect(toastMock).not.toHaveBeenCalled();
        expect(screen.getByText('addCloud.preparingTitle')).toBeInTheDocument();
        expect(recheckMock).toHaveBeenLastCalledWith(true);
    });

    it('makes one cloud when the button is pressed again while the request is out', async () => {
        addCloudMock.mockReturnValue(new Promise(() => undefined));
        open({ used: 1, limit: 3, canAdd: true }, tier(3));

        await press('addCloud.create');
        const button = document.querySelector('[aria-busy="true"], button[disabled]');
        expect(button).not.toBeNull();
        await act(async () => {
            screen.getAllByRole('button').forEach(each => fireEvent.click(each));
        });

        expect(addCloudMock).toHaveBeenCalledTimes(1);
    });

    it('counts from the re-read clouds after a refusal, so a cloud made meanwhile shows', async () => {
        addCloudMock.mockRejectedValueOnce(new Error('timeout'));
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');

        (useCloudQuota as jest.Mock).mockReturnValue({ used: 2, limit: 3, isLoading: false, canAdd: true });
        view.rerender(<AddCloudFlowHost />);

        expect(screen.getByText('addCloud.countChangeOfMax:2>3/3')).toBeInTheDocument();
    });

    it('keeps the step up, with its button off, while the clouds are read again in the background', () => {
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));

        (useCloudQuota as jest.Mock).mockReturnValue({
            used: 1,
            limit: 3,
            isLoading: false,
            isFetching: true,
            canAdd: true,
        });
        view.rerender(<AddCloudFlowHost />);

        expect(screen.getByText('addCloud.confirmTitle')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'addCloud.create' })).toBeDisabled();
    });

    it('waits for the re-read before offering the step — the cached verdict may be out of date', () => {
        const { rerender } = open({ used: 2, limit: 3, canAdd: true, isFetching: true }, tier(3));

        expect(screen.queryByText('addCloud.confirmTitle')).not.toBeInTheDocument();

        (useCloudQuota as jest.Mock).mockReturnValue({
            used: 3,
            limit: 3,
            isLoading: false,
            isFetching: false,
            canAdd: false,
            reason: 'limitReached',
        });
        rerender(<AddCloudFlowHost />);

        expect(addCloudMock).not.toHaveBeenCalled();
        expect(screen.getByText('addAccount.limitDialog.title')).toBeInTheDocument();
    });

    it('stays on the step and says so when the server refuses, and lets the person try again', async () => {
        addCloudMock.mockRejectedValueOnce(new Error('409 CONFLICT'));
        open({ used: 1, limit: 3, canAdd: true }, tier(3));

        await press('addCloud.create');

        expect(screen.getByText('addCloud.confirmTitle')).toBeInTheDocument();
        expect(screen.getByText('addAccount.addFailed')).toBeInTheDocument();
        expect(useAddCloudRequest.getState().isOpen).toBe(true);

        await press('addCloud.create');

        expect(addCloudMock).toHaveBeenCalledTimes(2);
        expect(screen.getByText('addCloud.preparingTitle')).toBeInTheDocument();
    });

    it('re-reads the allowance after a refusal, and shows the limit when another device took the last slot', async () => {
        addCloudMock.mockRejectedValueOnce(new Error('409 CONFLICT'));
        const view = open({ used: 2, limit: 3, canAdd: true }, tier(3));

        await press('addCloud.create');
        expect(refreshQuotaMock).toHaveBeenCalledTimes(1);

        (useCloudQuota as jest.Mock).mockReturnValue({
            used: 3,
            limit: 3,
            isLoading: false,
            canAdd: false,
            reason: 'limitReached',
        });
        view.rerender(<AddCloudFlowHost />);

        expect(screen.getByText('addAccount.limitDialog.title')).toBeInTheDocument();
    });

    it('shows no limit dialog when the quota fills up under its own request', async () => {
        const view = open({ used: 2, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');

        (useCloudQuota as jest.Mock).mockReturnValue({
            used: 3,
            limit: 3,
            isLoading: false,
            canAdd: false,
            reason: 'limitReached',
        });
        view.rerender(<AddCloudFlowHost />);

        expect(screen.queryByText('addAccount.limitDialog.title')).not.toBeInTheDocument();
        expect(screen.getByText('addCloud.preparingTitle')).toBeInTheDocument();
    });

    it('says why and closes when the server no longer finds the membership valid', () => {
        open({ used: 0, limit: 3, canAdd: false, reason: 'canceled' }, tier(3));

        expect(toastMock).toHaveBeenCalledWith({ title: 'addAccount.subscriptionCanceled', variant: 'destructive' });
        expect(addCloudMock).not.toHaveBeenCalled();
        expect(useAddCloudRequest.getState().isOpen).toBe(false);
    });
});

describe('AddCloudFlowHost — while the cloud is being set up', () => {
    it('can be closed while it waits, and the cloud keeps being made', async () => {
        open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');

        await press('addCloud.close');

        expect(useAddCloudRequest.getState().isOpen).toBe(false);
        expect(retryMock).not.toHaveBeenCalled();
    });

    it('moves to the ready step once the cloud turns active, and stops re-reading', async () => {
        await openReady();

        expect(screen.getByText('addCloud.readyTitle')).toBeInTheDocument();
        expect(recheckMock).toHaveBeenLastCalledWith(false);
    });

    it('offers a retry when setup fails, and waits again after it', async () => {
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');
        becomes(view, { id: 'CL9', status: 'error' });

        expect(screen.getByText('addCloud.failedTitle')).toBeInTheDocument();

        ownedCloud = { id: 'CL9', status: 'reserved' };
        await press('mypage.cloudManage.hub.retry');

        expect(retryMock).toHaveBeenCalledTimes(1);
        expect(screen.getByText('addCloud.preparingTitle')).toBeInTheDocument();
    });

    it('keeps waiting after a retry while the list still answers with the failure it had before', async () => {
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');
        becomes(view, { id: 'CL9', status: 'error', updatedAt: 100 });

        await press('mypage.cloudManage.hub.retry');
        expect(screen.getByText('addCloud.preparingTitle')).toBeInTheDocument();

        becomes(view, { id: 'CL9', status: 'error', updatedAt: 200 });
        expect(screen.getByText('addCloud.failedTitle')).toBeInTheDocument();

        becomes(view, { id: 'CL9', status: 'active', updatedAt: 300 });
        expect(screen.getByText('addCloud.readyTitle')).toBeInTheDocument();
    });

    it('reads a retry answered with the failure, or with no status, as refused', async () => {
        retryMock.mockResolvedValue({ id: 'CL9', status: 'error' });
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');
        becomes(view, { id: 'CL9', status: 'error' });

        await press('mypage.cloudManage.hub.retry');

        expect(screen.getByText('addCloud.failedTitle')).toBeInTheDocument();
        expect(screen.getByText('mypage.cloudManage.hub.retryFailed')).toBeInTheDocument();
    });

    it('offers no retry for a failed cloud the server cannot set up again', async () => {
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');
        becomes(view, { id: 'CL9', status: 'error', slotId: 'S1' });

        expect(screen.getAllByText('addCloud.failedNoRetrySubtitle').length).toBeGreaterThan(0);
        expect(screen.queryByRole('button', { name: 'mypage.cloudManage.hub.retry' })).not.toBeInTheDocument();
    });

    it('stays on the failed step when the retry is refused', async () => {
        retryMock.mockRejectedValue(new Error('500'));
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');
        becomes(view, { id: 'CL9', status: 'error' });

        await press('mypage.cloudManage.hub.retry');

        expect(screen.getByText('addCloud.failedTitle')).toBeInTheDocument();
        expect(screen.getByText('mypage.cloudManage.hub.retryFailed')).toBeInTheDocument();
    });
});

describe('AddCloudFlowHost — a retry whose answer was lost', () => {
    const openRetryFailed = async () => {
        retryMock.mockRejectedValue(new Error('timeout'));
        const view = open({ used: 1, limit: 3, canAdd: true }, tier(3));
        await press('addCloud.create');
        becomes(view, { id: 'CL9', status: 'error', updatedAt: 100 });
        await press('mypage.cloudManage.hub.retry');
        expect(screen.getByText('mypage.cloudManage.hub.retryFailed')).toBeInTheDocument();
        return view;
    };

    it('waits again when the list says the cloud is being set up after all', async () => {
        const view = await openRetryFailed();

        becomes(view, { id: 'CL9', status: 'reserved', updatedAt: 200 });

        expect(screen.getByText('addCloud.preparingTitle')).toBeInTheDocument();
        expect(recheckMock).toHaveBeenLastCalledWith(true);
    });

    it('does not carry the retry error into the ready step', async () => {
        const view = await openRetryFailed();

        becomes(view, { id: 'CL9', status: 'active', updatedAt: 200 });

        expect(screen.getByText('addCloud.readyTitle')).toBeInTheDocument();
        expect(screen.queryByText('mypage.cloudManage.hub.retryFailed')).not.toBeInTheDocument();
    });
});

describe('AddCloudFlowHost — naming the cloud', () => {
    const typeName = (value: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value } });

    it('saves the trimmed name and shows the name the server answered with', async () => {
        saveNameMock.mockResolvedValue({ id: 'CL9', name: 'Lemon' });
        await openReady();
        await press('addCloud.nameIt');

        expect(screen.getByRole('button', { name: 'addCloud.saveName' })).toBeDisabled();

        typeName('  Lemon ');
        await press('addCloud.saveName');

        expect(saveNameMock).toHaveBeenCalledWith({ id: 'CL9', name: 'Lemon' });
        expect(screen.getByText('addCloud.doneTitle:Lemon')).toBeInTheDocument();
    });

    it('stays on the step and says so when the name was not saved', async () => {
        saveNameMock.mockRejectedValue(new Error('the cloud name was not saved'));
        await openReady();
        await press('addCloud.nameIt');

        typeName('Lemon');
        await press('addCloud.saveName');

        expect(screen.getByText('addCloud.nameTitle')).toBeInTheDocument();
        expect(screen.getByText('addCloud.nameSaveError')).toBeInTheDocument();
        expect(screen.getByRole('textbox')).toHaveValue('Lemon');
    });

    it('refuses a name over twenty characters without asking the server', async () => {
        await openReady();
        await press('addCloud.nameIt');

        typeName('a'.repeat(21));

        expect(screen.getByRole('button', { name: 'addCloud.saveName' })).toBeDisabled();
        expect(saveNameMock).not.toHaveBeenCalled();
    });

    it('counts a name by its characters, so twenty emoji fit and surrounding spaces do not count', async () => {
        await openReady();
        await press('addCloud.nameIt');

        typeName(` ${'😀'.repeat(20)} `);

        expect(screen.getByRole('button', { name: 'addCloud.saveName' })).toBeEnabled();
    });

    it('asks before closing once a name was typed, even after going back a step', async () => {
        await openReady();
        await press('addCloud.nameIt');
        typeName('Lemon');
        await press('common.back');

        await press('common.close');

        expect(screen.getByText('addCloud.exitTitle')).toBeInTheDocument();
        expect(useAddCloudRequest.getState().isOpen).toBe(true);
    });

    it('skips the name on later and finishes with the name the cloud already has', async () => {
        await openReady();

        await press('stepFlow.later');

        expect(saveNameMock).not.toHaveBeenCalled();
        expect(screen.getByText('addCloud.doneTitleUnnamed')).toBeInTheDocument();
        expect(screen.queryByText(/cloud-9/)).not.toBeInTheDocument();
    });
});

describe('AddCloudFlowHost — after the cloud is ready', () => {
    it('enters the new cloud and hands over to place creation', async () => {
        await openReady();
        await press('stepFlow.later');

        await press('addCloud.firstPlace');

        expect(switchCloudMock).toHaveBeenCalledWith('CL9');
        expect(screen.getByText('create-place-dialog')).toBeInTheDocument();
    });

    it('stays on the last step when the cloud cannot be entered', async () => {
        switchCloudMock.mockRejectedValue(new Error('offline'));
        await openReady();
        await press('stepFlow.later');

        await press('addCloud.firstPlace');

        expect(screen.getByText('addCloud.enterError')).toBeInTheDocument();
        expect(screen.queryByText('create-place-dialog')).not.toBeInTheDocument();
    });

    it('closes on later without entering the cloud', async () => {
        await openReady();
        await press('stepFlow.later');

        await press('stepFlow.later');

        expect(switchCloudMock).not.toHaveBeenCalled();
        expect(useAddCloudRequest.getState().isOpen).toBe(false);
    });
});
