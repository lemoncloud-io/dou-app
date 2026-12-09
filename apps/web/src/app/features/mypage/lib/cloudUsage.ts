export type BoolFlag = 0 | 1;
export interface PriceInfo {
    currency: string;
    millis: number;
    double?: number;
}
export type UsageBucketKey = 'storage' | 'compute' | 'traffic' | 'other';
export interface UsageLine {
    key: string;
    useType: string;
    services: string[];
    mixed?: BoolFlag;
    unit?: string;
    quantity: number;
    price$: PriceInfo;
}
export interface UsageBucket {
    bucket: UsageBucketKey;
    price$: PriceInfo;
    line$$: UsageLine[];
}
export interface UsageDay {
    date: string;
    price$: PriceInfo;
    bucket$: { [K in UsageBucketKey]?: number };
    estimated?: BoolFlag;
    source?: 'aws' | 'usage';
}
export interface UsageHour {
    hour: string;
    price$: PriceInfo;
}
export interface UsageCalib {
    status: 'ok' | 'none' | 'capped';
    date?: string;
    factor?: number;
    rawFactor?: number;
}
export interface UsageCost {
    status: 'ok' | 'empty' | 'unavailable';
    from: string;
    to: string;
    lastDate?: string;
    days: number;
    currency: 'USD';
    totalPrice$?: PriceInfo;
    forecastPrice$?: PriceInfo;
    bucket$$: UsageBucket[];
    day$$: UsageDay[];
}
export interface UsageMetricItem {
    key: string;
    bucket: UsageBucketKey;
    service: string;
    unit: string;
    value: number;
}
export interface UsageMetric {
    status: 'ok' | 'limited' | 'unavailable';
    date: string;
    period: number;
    fetchedAt?: number;
    cached?: BoolFlag;
    isMock?: BoolFlag;
    item$$: UsageMetricItem[];
    hour$$?: UsageHour[];
    calib$?: UsageCalib;
}
export type SpendAmounts = Partial<Record<SpendGroupKey, PriceInfo>>;
export interface UsageTrendHour {
    hour: string;
    group$: SpendAmounts;
}
export interface UsageTrendDay {
    date: string;
    source: 'aws' | 'usage';
    estimated?: BoolFlag;
    group$: SpendAmounts;
    hour$$: UsageTrendHour[];
    line$$: UsageLine[];
}
export interface UsageTrendMonth {
    month: string;
    source: 'aws' | 'mixed';
    group$: SpendAmounts;
    line$$: UsageLine[];
}
export interface UsageTrend {
    grain?: UsageGrain;
    month$$?: UsageTrendMonth[];
    from: string;
    to: string;
    hourlyFrom: string;
    day$$: UsageTrendDay[];
    forecastPrice$?: PriceInfo;
    calib$?: UsageCalib;
}
export interface CloudUsageView {
    cloudId: string;
    workspaceId: string;
    month: string;
    estimated: 1;
    priceBasis: 'aws-unblended';
    scope: 'account';
    cost$: UsageCost;
    metric$: UsageMetric;
    trend$?: UsageTrend;
}

export type UsageErrorKind = 'gone' | 'notReady' | 'invalid' | 'other';

export const usageErrorKind = (error: unknown): UsageErrorKind => {
    const status = (error as { status?: number } | null)?.status;
    if (status === 403 || status === 404) return 'gone';
    if (status === 409) return 'notReady';
    if (status === 400) return 'invalid';
    return 'other';
};

export const priceValue = (price?: PriceInfo): number => price?.double ?? (price?.millis ?? 0) / 1000;

export const formatUsd = (value: number, locale: string, digits = 2): string =>
    new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: 'USD',
        currencyDisplay: 'narrowSymbol',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    }).format(value);

export type SpendGroupKey =
    | 'logs'
    | 'dataStorage'
    | 'dataAccess'
    | 'functions'
    | 'messaging'
    | 'fileRequests'
    | 'realtime'
    | 'other';

const LINE_GROUP: Record<string, SpendGroupKey> = {
    'log.ingest': 'logs',
    'storage.size': 'dataStorage',
    'ddb.backup': 'dataStorage',
    's3.tags': 'dataStorage',
    'ddb.read': 'dataAccess',
    'ddb.write': 'dataAccess',
    'lambda.duration': 'functions',
    'lambda.requests': 'functions',
    'queue.requests': 'messaging',
    'sns.delivery': 'messaging',
    's3.requests': 'fileRequests',
    'ws.messages': 'realtime',
};

const METRIC_GROUP: Record<string, SpendGroupKey> = {
    logIngestBytes: 'logs',
    ddbReadUnits: 'dataAccess',
    ddbWriteUnits: 'dataAccess',
    lambdaInvocations: 'functions',
    lambdaDurationMs: 'functions',
    sqsRequests: 'messaging',
    wsMessages: 'realtime',
};

export const spendGroupOfLine = (key: string): SpendGroupKey => LINE_GROUP[key] ?? 'other';
export const spendGroupOfMetric = (key: string): SpendGroupKey => METRIC_GROUP[key] ?? 'other';

export interface SpendGroup {
    key: SpendGroupKey;
    price: number;
    lines: UsageLine[];
}

export const spendGroups = (cost: UsageCost): SpendGroup[] => {
    const lines = cost.bucket$$.flatMap(bucket => bucket.line$$);
    const lineSum = lines.reduce((sum, line) => sum + priceValue(line.price$), 0);
    const rest = priceValue(cost.totalPrice$) - lineSum;
    const groups = lines.reduce<Map<SpendGroupKey, SpendGroup>>((acc, line) => {
        const key = spendGroupOfLine(line.key);
        const group = acc.get(key) ?? { key, price: 0, lines: [] };
        return acc.set(key, { ...group, price: group.price + priceValue(line.price$), lines: [...group.lines, line] });
    }, new Map());
    const other = groups.get('other') ?? { key: 'other' as const, price: 0, lines: [] };
    const withRest = rest >= 0.005 ? groups.set('other', { ...other, price: other.price + rest }) : groups;
    return [...withRest.values()]
        .filter(group => group.price >= 0.005)
        .map(group => ({
            ...group,
            lines: [...group.lines].sort((a, b) => priceValue(b.price$) - priceValue(a.price$)),
        }))
        .sort((a, b) => b.price - a.price);
};

export const formatMetricValue = (item: UsageMetricItem, locale: string): string => {
    if (item.unit === 'Bytes') {
        return new Intl.NumberFormat(locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 0 }).format(
            item.value / 1_000_000
        );
    }
    if (item.unit === 'Milliseconds') {
        return new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute', maximumFractionDigits: 0 }).format(
            item.value / 60_000
        );
    }
    return new Intl.NumberFormat(locale, {
        notation: item.value >= 10_000 ? 'compact' : 'standard',
        maximumFractionDigits: 1,
    }).format(item.value);
};

export type UsageGrain = 'day' | 'month';

export interface UsagePeriod {
    from: string;
    to: string;
    grain?: UsageGrain;
}

const KST_OFFSET = 9 * 3600 * 1000;

export const todayKst = (now: number = Date.now()): string => new Date(now + KST_OFFSET).toISOString().slice(0, 10);

export const addDays = (date: string, n: number): string =>
    new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export const monthOf = (date: string, shift = 0): string => {
    const [y, m] = date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + shift, 1)).toISOString().slice(0, 7);
};

export const monthPeriod = (month: string): UsagePeriod => {
    const [y, m] = month.split('-').map(Number);
    return { from: `${month}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
};

export const weekPeriod = (today: string = todayKst()): UsagePeriod => ({ from: addDays(today, -6), to: today });

export const recentMonths = (today: string = todayKst(), count = 13): string[] =>
    Array.from({ length: count }, (_, i) => monthOf(today, -i));

const usdPrice = (double: number): PriceInfo => ({ currency: 'USD', millis: Math.round(double * 1000), double });

export const sumAmounts = (list: SpendAmounts[]): SpendAmounts =>
    list.reduce<SpendAmounts>(
        (acc, amounts) =>
            Object.entries(amounts).reduce<SpendAmounts>(
                (inner, [key, value]) => ({
                    ...inner,
                    [key]: usdPrice(priceValue(inner[key as SpendGroupKey]) + priceValue(value)),
                }),
                acc
            ),
        {}
    );

export const amountTotal = (amounts: SpendAmounts): number =>
    Object.values(amounts).reduce<number>((sum, value) => sum + priceValue(value), 0);

export const rankAmounts = (amounts: SpendAmounts): Array<[SpendGroupKey, number]> =>
    (Object.entries(amounts) as Array<[SpendGroupKey, PriceInfo | undefined]>)
        .map(([key, value]): [SpendGroupKey, number] => [key, priceValue(value)])
        .filter(([, value]) => value > 0)
        .sort((a, b) => b[1] - a[1]);

export const dayAmounts = (day: UsageTrendDay): SpendAmounts => day.group$;

export const lineId = (line: UsageLine): string => line.key || line.useType;

export const lineGroups = (lines: UsageLine[]): SpendGroup[] => {
    const merged = lines.reduce<Map<string, UsageLine>>((acc, line) => {
        const id = lineId(line);
        const prev = acc.get(id);
        if (!prev) return acc.set(id, line);
        return acc.set(id, {
            ...line,
            services: [...new Set([...prev.services, ...line.services])],
            ...(prev.mixed || line.mixed ? { mixed: 1 as const } : {}),
            quantity: prev.quantity + line.quantity,
            price$: usdPrice(priceValue(prev.price$) + priceValue(line.price$)),
        });
    }, new Map());
    return spendGroups({
        status: 'ok',
        from: '',
        to: '',
        days: 0,
        currency: 'USD',
        totalPrice$: undefined,
        bucket$$: [{ bucket: 'other', price$: { currency: 'USD', millis: 0 }, line$$: [...merged.values()] }],
        day$$: [],
    });
};

export const trendGroups = (days: Array<{ line$$: UsageLine[] }>): SpendGroup[] =>
    lineGroups(days.flatMap(day => day.line$$));

export const MAX_PERIOD_DAYS = 31;

export const periodDays = (period: UsagePeriod): number =>
    Math.round((Date.parse(period.to) - Date.parse(period.from)) / 86_400_000) + 1;

export type PeriodFix = 'none' | 'reordered' | 'trimmed' | 'future';

export const fixPeriod = (
    next: UsagePeriod,
    changed: 'from' | 'to',
    today: string,
    maxDays = MAX_PERIOD_DAYS
): { period: UsagePeriod; fix: PeriodFix } => {
    const future = next.from > today || next.to > today;
    const capped = { from: next.from > today ? today : next.from, to: next.to > today ? today : next.to };
    const ordered =
        capped.from <= capped.to
            ? capped
            : changed === 'from'
              ? { from: capped.from, to: capped.from }
              : { from: capped.to, to: capped.to };
    const tooLong = periodDays(ordered) > maxDays;
    const period = !tooLong
        ? ordered
        : changed === 'from'
          ? { from: ordered.from, to: addDays(ordered.from, maxDays - 1) }
          : { from: addDays(ordered.to, -(maxDays - 1)), to: ordered.to };
    return {
        period,
        fix: tooLong ? 'trimmed' : ordered !== capped ? 'reordered' : future ? 'future' : 'none',
    };
};

export const shiftPeriod = (period: UsagePeriod, direction: -1 | 1, today: string, earliest = ''): UsagePeriod => {
    const span = periodDays(period);
    const to = addDays(period.to, direction * span);
    const capped = to > today ? today : to;
    const from = addDays(capped, -(span - 1));
    if (!earliest || from >= earliest) return { from, to: capped };
    const end = addDays(earliest, span - 1);
    return { from: earliest, to: end > today ? today : end };
};

export const HISTORY_DAYS = 366;

export const MAX_PERIOD_MONTHS = 12;

export interface MonthRange {
    from: string;
    to: string;
}

const monthIndex = (month: string): number => {
    const [y, m] = month.split('-').map(Number);
    return y * 12 + (m - 1);
};

export const monthCount = (range: MonthRange): number => monthIndex(range.to) - monthIndex(range.from) + 1;

export const fixMonthRange = (
    next: MonthRange,
    changed: 'from' | 'to',
    current: string,
    maxMonths = MAX_PERIOD_MONTHS
): { range: MonthRange; fix: PeriodFix } => {
    const future = next.from > current || next.to > current;
    const capped = { from: next.from > current ? current : next.from, to: next.to > current ? current : next.to };
    const ordered =
        capped.from <= capped.to
            ? capped
            : changed === 'from'
              ? { from: capped.from, to: capped.from }
              : { from: capped.to, to: capped.to };
    const tooLong = monthCount(ordered) > maxMonths;
    const range = !tooLong
        ? ordered
        : changed === 'from'
          ? { from: ordered.from, to: monthOf(`${ordered.from}-01`, maxMonths - 1) }
          : { from: monthOf(`${ordered.to}-01`, -(maxMonths - 1)), to: ordered.to };
    return {
        range,
        fix: tooLong ? 'trimmed' : ordered !== capped ? 'reordered' : future ? 'future' : 'none',
    };
};

export const shiftMonthRange = (
    range: MonthRange,
    direction: -1 | 1,
    current: string,
    earliestMonth = ''
): MonthRange => {
    const span = monthCount(range);
    const to = monthOf(`${range.to}-01`, direction * span);
    const capped = to > current ? current : to;
    const from = monthOf(`${capped}-01`, -(span - 1));
    if (!earliestMonth || from >= earliestMonth) return { from, to: capped };
    const end = monthOf(`${earliestMonth}-01`, span - 1);
    return { from: earliestMonth, to: end > current ? current : end };
};

export const monthRangePeriod = (range: MonthRange, today: string, earliest = ''): UsagePeriod => {
    const end = monthPeriod(range.to).to;
    const from = `${range.from}-01`;
    return { from: earliest && from < earliest ? earliest : from, to: end > today ? today : end, grain: 'month' };
};
