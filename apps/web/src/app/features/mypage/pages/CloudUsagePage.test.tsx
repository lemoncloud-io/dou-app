import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

import { addDays, todayKst, type CloudUsageView, type UsagePeriod, type UsageTrendDay } from '../lib/cloudUsage';

import { CloudUsagePage } from './CloudUsagePage';

interface QueryState {
    data?: CloudUsageView;
    error?: unknown;
    isPending?: boolean;
}

const navigate = jest.fn();
const usageCalls: { cloudId?: string; period: UsagePeriod }[] = [];
let owned: { cloud?: { id: string; name: string }; isResolved: boolean };
let hourState: QueryState;
let periodState: QueryState;

jest.mock('react-router-dom', () => ({ useParams: () => ({ cloudId: 'CL1' }) }));
jest.mock('../../../navigation/usePageTransition', () => ({
    ...jest.requireActual('../../../navigation/usePageTransition'),
    useNavigateWithTransition: () => navigate,
}));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../../../ui/components/SafeAreaBottomSpacer', () => ({ SafeAreaBottomSpacer: () => null }));
jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));
jest.mock('../hooks/useOwnedCloud', () => ({ useOwnedCloud: () => owned }));
jest.mock('../hooks/useCloudUsage', () => ({
    useCloudUsage: (cloudId: string | undefined, period: UsagePeriod) => {
        usageCalls.push({ cloudId, period });
        const state = period.from === period.to ? hourState : periodState;
        return { isPending: false, isFetching: false, refetch: jest.fn(), ...state };
    },
}));

const K = 'mypage.cloudManage.usage';
const today = todayKst();
const yesterday = addDays(today, -1);
const usd = (double: number) => ({ currency: 'USD', millis: Math.round(double * 1000), double });

const dayOf = (date: string, over: Partial<UsageTrendDay> = {}): UsageTrendDay => ({
    date,
    source: 'aws',
    group$: { messaging: usd(0.02), logs: usd(0.01) },
    hour$$: [],
    line$$: [],
    ...over,
});

const usageOf = (days: UsageTrendDay[], over: Partial<CloudUsageView> = {}): CloudUsageView => ({
    cloudId: 'CL1',
    workspaceId: 'W1',
    month: today.slice(0, 7),
    estimated: 1,
    priceBasis: 'aws-unblended',
    scope: 'account',
    cost$: {
        status: 'ok',
        from: days[0]?.date ?? today,
        to: today,
        days: days.length,
        currency: 'USD',
        bucket$$: [],
        day$$: [],
    },
    metric$: { status: 'ok', date: today, period: 3600, item$$: [] },
    trend$: { grain: 'day', from: days[0]?.date ?? today, to: today, hourlyFrom: addDays(today, -13), day$$: days },
    ...over,
});

const hourly = (date: string) => [
    { hour: `${date}T09`, group$: { messaging: usd(0.003) } },
    { hour: `${date}T10`, group$: { logs: usd(0.001) } },
];

const lastHourDate = () => [...usageCalls].reverse().find(c => c.period.from === c.period.to)?.period.from;

beforeEach(() => {
    jest.clearAllMocks();
    usageCalls.length = 0;
    owned = { cloud: { id: 'CL1', name: 'Lemon' }, isResolved: true };
    hourState = { data: usageOf([dayOf(today, { source: 'usage', hour$$: hourly(today) })]) };
    periodState = { data: usageOf([dayOf(yesterday), dayOf(today, { source: 'usage' })]) };
});

describe('CloudUsagePage', () => {
    it('draws every section for a cloud with usage', () => {
        render(<CloudUsagePage />);

        expect(screen.getByText('Lemon')).toBeInTheDocument();
        expect(screen.getByText(`${K}.todaySoFar`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.peakHour`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.periodSpent`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.todayTitle`)).toBeInTheDocument();
        expect(usageCalls[0]).toMatchObject({ cloudId: 'CL1', period: { from: today, to: today } });
        expect(navigate).not.toHaveBeenCalled();
    });

    it('announces the wait for the cloud catalog, and nothing once it answered', () => {
        owned = { isResolved: false };
        const { rerender } = render(<CloudUsagePage />);
        expect(screen.getByRole('status', { name: 'common.loading' })).toBeInTheDocument();

        owned = { cloud: { id: 'CL1', name: 'Lemon' }, isResolved: true };
        rerender(<CloudUsagePage />);
        expect(screen.queryByRole('status', { name: 'common.loading' })).not.toBeInTheDocument();
    });

    it('says a day has no hourly values and still shows its amounts', () => {
        hourState = { data: usageOf([dayOf(today, { hour$$: [] })]) };

        render(<CloudUsagePage />);

        expect(screen.getByText(`${K}.noHourly`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.noHourlyHint`)).toBeInTheDocument();
    });

    it('shows a new cloud with no days yet as empty, not as an error', () => {
        hourState = { data: usageOf([]) };
        periodState = { data: usageOf([]) };

        render(<CloudUsagePage />);

        expect(screen.getByText(`${K}.dayEmpty`)).toBeInTheDocument();
        expect(screen.getAllByText(`${K}.periodEmpty`).length).toBeGreaterThan(0);
        expect(screen.queryByText(`${K}.failed`)).not.toBeInTheDocument();
    });

    it('says when AWS costs could not be read for the period', () => {
        periodState = {
            data: usageOf([], {
                cost$: {
                    status: 'unavailable',
                    from: today,
                    to: today,
                    days: 0,
                    currency: 'USD',
                    bucket$$: [],
                    day$$: [],
                },
            }),
        };

        render(<CloudUsagePage />);

        expect(screen.getByText(`${K}.unavailable`)).toBeInTheDocument();
    });

    it('keeps the hourly section and the period pickers when only the period read fails', () => {
        periodState = { error: { status: 500 } };

        render(<CloudUsagePage />);

        expect(screen.getByText(`${K}.todaySoFar`)).toBeInTheDocument();
        expect(screen.getByText(`${K}.grain.day`)).toBeInTheDocument();
        expect(screen.getAllByText(`${K}.failed`).length).toBeGreaterThan(0);
        expect(screen.getByText(`${K}.refresh`)).toBeInTheDocument();
    });

    it('offers the last 7 days back when the server refuses the chosen range', () => {
        periodState = { error: { status: 400 } };

        render(<CloudUsagePage />);
        fireEvent.click(screen.getByText(`${K}.grain.month`));
        usageCalls.length = 0;
        fireEvent.click(screen.getByText(`${K}.resetRange`));

        const last = usageCalls[usageCalls.length - 1].period;
        expect(screen.getByText(`${K}.invalidRange`)).toBeInTheDocument();
        expect(last).toMatchObject({ grain: 'day', from: addDays(today, -6), to: today });
    });

    it('marks a calibration factor that hit its limit', () => {
        const data = usageOf([dayOf(today, { source: 'usage', hour$$: hourly(today) })]);
        hourState = {
            data: { ...data, trend$: { ...data.trend$!, calib$: { status: 'capped', factor: 3, rawFactor: 4.2 } } },
        };

        render(<CloudUsagePage />);

        expect(screen.getByText(`${K}.calib.capped`)).toBeInTheDocument();
    });

    it('leaves for the cloud list on 403', () => {
        hourState = { error: { status: 403 } };

        render(<CloudUsagePage />);

        expect(navigate).toHaveBeenCalledWith('/mypage/cloud-manage', { replace: true });
    });

    it('leaves for the cloud list when the cloud is not mine', () => {
        owned = { cloud: undefined, isResolved: true };

        render(<CloudUsagePage />);

        expect(navigate).toHaveBeenCalledWith('/mypage/cloud-manage', { replace: true });
        expect(usageCalls.every(c => c.cloudId === undefined)).toBe(true);
    });

    it('says the cloud is not ready on 409, without a retry', () => {
        hourState = { error: { status: 409 } };

        render(<CloudUsagePage />);

        expect(screen.getByText(`${K}.notReady`)).toBeInTheDocument();
        expect(screen.queryByText(`${K}.refresh`)).not.toBeInTheDocument();
    });

    it('moves the hourly section to a day picked in the period bars', () => {
        const scrollIntoView = jest.fn();
        Element.prototype.scrollIntoView = scrollIntoView;
        render(<CloudUsagePage />);

        const periodBars = screen.getByRole('group', { name: `${K}.periodTitle` });
        fireEvent.click(Array.from(periodBars.querySelectorAll('button')).find(b => !b.disabled)!);

        expect(lastHourDate()).toBe(yesterday);
        expect(scrollIntoView).toHaveBeenCalled();
    });

    it('opens a picked month by day', () => {
        periodState = {
            data: usageOf([], {
                trend$: {
                    grain: 'month',
                    from: `${today.slice(0, 7)}-01`,
                    to: today,
                    hourlyFrom: today,
                    day$$: [],
                    month$$: [{ month: today.slice(0, 7), source: 'aws', group$: { logs: usd(0.5) }, line$$: [] }],
                },
            }),
        };
        render(<CloudUsagePage />);
        fireEvent.click(screen.getByText(`${K}.grain.month`));

        const monthBars = screen.getByRole('group', { name: `${K}.periodTitle` });
        const buttons = monthBars.querySelectorAll('button');
        fireEvent.click(buttons[buttons.length - 1]);

        const last = usageCalls[usageCalls.length - 1].period;
        expect(last).toMatchObject({ grain: 'day', from: `${today.slice(0, 7)}-01`, to: today });
    });
});
