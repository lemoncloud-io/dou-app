import {
    addDays,
    amountTotal,
    monthPeriod,
    priceValue,
    sumAmounts,
    todayKst,
    type UsagePeriod,
    type CloudUsageView,
    type UsageBucket,
    type UsageCost,
    type UsageCalib,
    type UsageDay,
    type UsageHour,
    type UsageLine,
    type UsageMetric,
    type SpendAmounts,
    type SpendGroupKey,
    type UsageTrend,
    type UsageTrendDay,
} from './cloudUsage';

export type CloudUsageDemoScenario =
    | 'ok'
    | 'newCloud'
    | 'capped'
    | 'empty'
    | 'unavailable'
    | 'limited'
    | 'metricUnavailable'
    | 'notReady'
    | 'failed';

const usd = (double: number) => ({ currency: 'USD', millis: Math.round(double * 1000), double });

const SHARE = { storage: 0.66, compute: 0.2, traffic: 0.004, other: 0.136 } as const;

const LINES: Record<keyof typeof SHARE, Array<Omit<UsageLine, 'price$'> & { share: number }>> = {
    storage: [
        {
            key: 'log.ingest',
            useType: 'APN2-VendedLog-Bytes',
            services: ['logs'],
            unit: 'GB',
            quantity: 0,
            share: 0.62,
        },
        {
            key: 'storage.size',
            useType: 'APN2-TimedStorage-ByteHrs',
            services: ['s3', 'dynamodb', 'logs'],
            mixed: 1,
            unit: 'GB-Mo',
            quantity: 0,
            share: 0.18,
        },
        {
            key: 'ddb.read',
            useType: 'APN2-ReadRequestUnits',
            services: ['dynamodb'],
            unit: 'RRU',
            quantity: 0,
            share: 0.12,
        },
        {
            key: 'ddb.write',
            useType: 'APN2-WriteRequestUnits',
            services: ['dynamodb'],
            unit: 'WRU',
            quantity: 0,
            share: 0.08,
        },
    ],
    compute: [
        {
            key: 'lambda.duration',
            useType: 'APN2-Lambda-GB-Second',
            services: ['lambda'],
            unit: 'GB-Second',
            quantity: 0,
            share: 0.7,
        },
        {
            key: 'lambda.requests',
            useType: 'APN2-Request',
            services: ['lambda'],
            unit: 'Requests',
            quantity: 0,
            share: 0.1,
        },
        {
            key: 'queue.requests',
            useType: 'APN2-Requests-Tier1',
            services: ['sqs', 'sns', 's3'],
            mixed: 1,
            unit: 'Requests',
            quantity: 0,
            share: 0.2,
        },
    ],
    traffic: [
        {
            key: 's3.requests',
            useType: 'APN2-Requests-Tier2',
            services: ['s3'],
            unit: 'Requests',
            quantity: 0,
            share: 1,
        },
    ],
    other: [
        {
            key: 'ws.messages',
            useType: 'APN2-ApiGatewayMessage',
            services: ['apigateway'],
            unit: 'Messages',
            quantity: 0,
            share: 1,
        },
    ],
};

const daysIn = (month: string): number => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const dayTotal = (day: number): number =>
    +(0.32 + 0.16 * Math.abs(Math.sin(day * 1.7)) + (day % 7 === 3 ? 0.12 : 0)).toFixed(4);

const zeroBuckets = (): UsageBucket[] =>
    (['storage', 'compute', 'traffic', 'other'] as const).map(bucket => ({ bucket, price$: usd(0), line$$: [] }));

const KST = 9 * 3600 * 1000;
const kstNow = (): Date => new Date(Date.now() + KST);

const calibOf = (scenario: CloudUsageDemoScenario): UsageCalib => {
    if (scenario === 'newCloud') return { status: 'none' };
    if (scenario === 'capped') return { status: 'capped', date: addDays(todayKst(), -2), factor: 3, rawFactor: 9.3 };
    return { status: 'ok', date: addDays(todayKst(), -2), factor: 0.92, rawFactor: 0.92 };
};

const hoursOf = (scenario: CloudUsageDemoScenario): UsageHour[] => {
    const factor = calibOf(scenario).factor ?? 1;
    const base = scenario === 'capped' ? 0.004 : 0.016;
    return Array.from({ length: kstNow().getUTCHours() + 1 }, (_, h) => {
        const busy = h >= 9 && h <= 22 ? 1 : 0.35;
        const raw = base * busy * (1 + 0.4 * Math.abs(Math.sin(h * 1.3)));
        return {
            hour: `${todayKst()}T${String(h).padStart(2, '0')}`,
            price$: usd(+(raw * factor).toFixed(5)),
        };
    });
};

const split = (t: number) => ({
    storage: t * SHARE.storage,
    compute: t * SHARE.compute,
    traffic: t * SHARE.traffic,
    other: t * SHARE.other,
});

const cost = (month: string, scenario: CloudUsageDemoScenario): UsageCost => {
    const total = daysIn(month);
    const today = todayKst();
    const isCurrent = month === today.slice(0, 7);
    const base = { from: `${month}-01`, to: `${month}-${String(total).padStart(2, '0')}`, currency: 'USD' as const };
    if (scenario === 'empty') return { ...base, status: 'empty', days: 0, bucket$$: zeroBuckets(), day$$: [] };
    if (scenario === 'unavailable') return { ...base, status: 'unavailable', days: 0, bucket$$: [], day$$: [] };
    const awsUntil = addDays(today, -2);
    const firstDay = scenario === 'newCloud' ? addDays(today, -1) : `${month}-01`;
    const todayPart = hoursOf(scenario).reduce((sum, h) => sum + (h.price$.double ?? 0), 0);
    const factor = calibOf(scenario).factor ?? 1;
    const days: UsageDay[] = Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
        .filter(date => date >= firstDay && date <= today)
        .map(date => {
            const aws = scenario !== 'newCloud' && date <= awsUntil;
            const raw = dayTotal(Number(date.slice(8)));
            const t =
                date === today ? todayPart : aws ? raw : +(raw * (scenario === 'newCloud' ? 1.4 : factor)).toFixed(4);
            return {
                date,
                price$: usd(t),
                bucket$: split(t),
                source: aws ? 'aws' : 'usage',
                estimated: aws && date === awsUntil ? 1 : undefined,
            };
        });
    const awsDays = days.filter(d => d.source === 'aws');
    const sum = awsDays.reduce((acc, d) => acc + (d.price$.double ?? 0), 0);
    const all = days.reduce((acc, d) => acc + (d.price$.double ?? 0), 0);
    const buckets = (Object.keys(SHARE) as Array<keyof typeof SHARE>).map(bucket => {
        const value = sum * SHARE[bucket];
        return {
            bucket,
            price$: usd(+value.toFixed(4)),
            line$$: LINES[bucket].map(({ share, ...line }) => ({ ...line, price$: usd(+(value * share).toFixed(4)) })),
        };
    });
    return {
        ...base,
        status: awsDays.length ? 'ok' : 'empty',
        lastDate: awsDays[awsDays.length - 1]?.date,
        days: awsDays.length,
        totalPrice$: awsDays.length ? usd(+sum.toFixed(4)) : undefined,
        forecastPrice$: isCurrent && days.length ? usd(+((all / days.length) * total).toFixed(4)) : undefined,
        bucket$$: awsDays.length ? buckets : zeroBuckets(),
        day$$: days,
    };
};

const metric = (scenario: CloudUsageDemoScenario): UsageMetric => {
    const fetchedAt = Date.now() - 20 * 60 * 1000;
    const base = { date: todayKst(), period: 3600, fetchedAt, isMock: 1 as const };
    if (scenario === 'metricUnavailable') return { ...base, status: 'unavailable', item$$: [] };
    return {
        ...base,
        status: scenario === 'limited' ? 'limited' : 'ok',
        cached: 1,
        hour$$: hoursOf(scenario),
        calib$: calibOf(scenario),
        item$$: [
            { key: 'logIngestBytes', bucket: 'storage', service: 'logs', unit: 'Bytes', value: 183400212 },
            { key: 'ddbReadUnits', bucket: 'storage', service: 'dynamodb', unit: 'Count', value: 20110 },
            { key: 'ddbWriteUnits', bucket: 'storage', service: 'dynamodb', unit: 'Count', value: 3402 },
            { key: 'lambdaInvocations', bucket: 'compute', service: 'lambda', unit: 'Count', value: 8120 },
            { key: 'lambdaDurationMs', bucket: 'compute', service: 'lambda', unit: 'Milliseconds', value: 2311400 },
            { key: 'sqsRequests', bucket: 'compute', service: 'sqs', unit: 'Count', value: 4410 },
            { key: 'wsMessages', bucket: 'other', service: 'apigateway', unit: 'Count', value: 26000 },
        ],
    };
};

export const CLOUD_USAGE_DEMO_NAME = '우리 팀 클라우드';

const PEAK: Record<SpendGroupKey, number> = {
    logs: 0.011,
    functions: 0.0045,
    realtime: 0.0032,
    dataAccess: 0.0026,
    messaging: 0.0009,
    dataStorage: 0,
    fileRequests: 0.0002,
    other: 0.0003,
};
const STORAGE_PER_HOUR = 0.0024;

const LINE_SPLIT: Record<SpendGroupKey, Array<[string, number]>> = {
    logs: [['log.ingest', 1]],
    dataStorage: [
        ['storage.size', 0.8],
        ['ddb.backup', 0.2],
    ],
    dataAccess: [
        ['ddb.read', 0.6],
        ['ddb.write', 0.4],
    ],
    functions: [
        ['lambda.duration', 0.85],
        ['lambda.requests', 0.15],
    ],
    messaging: [
        ['queue.requests', 0.7],
        ['sns.delivery', 0.3],
    ],
    fileRequests: [['s3.requests', 1]],
    realtime: [['ws.messages', 1]],
    other: [],
};

const LINE_META = Object.fromEntries(
    Object.values(LINES)
        .flat()
        .map(({ share, ...line }) => [line.key, line])
) as Record<string, Omit<UsageLine, 'price$'>>;

const hourAmounts = (date: string, h: number, scenario: CloudUsageDemoScenario, spike: boolean): SpendAmounts => {
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    const busy = (h >= 9 && h <= 22 ? 1 : 0.3) * (weekend ? 0.55 : 1);
    const wave = 1 + 0.35 * Math.abs(Math.sin((h + Number(date.slice(8))) * 1.3));
    const [y, m] = date.split('-').map(Number);
    const season = 0.8 + 0.3 * Math.abs(Math.sin((y * 12 + m) * 0.9));
    const scale = (scenario === 'capped' ? 0.3 : 1) * season;
    return Object.fromEntries(
        (Object.keys(PEAK) as SpendGroupKey[]).map(key => {
            const base = key === 'dataStorage' ? STORAGE_PER_HOUR : PEAK[key] * busy * wave;
            const jump = spike && h === 15 ? (key === 'realtime' ? 9 : key === 'functions' ? 3 : 1) : 1;
            return [key, usd(+(base * jump * scale).toFixed(5))];
        })
    );
};

const HOURLY_KEEP_DAYS = 14;

const trendOf = (scenario: CloudUsageDemoScenario, period: UsagePeriod): UsageTrend => {
    const today = todayKst();
    const nowHour = kstNow().getUTCHours();
    const first = scenario === 'newCloud' ? addDays(today, -1) : addDays(today, -400);
    const hourlyFrom = addDays(today, -(HOURLY_KEEP_DAYS - 1));
    const last = period.to < today ? period.to : today;
    const span = Math.round((Date.parse(last) - Date.parse(period.from)) / 86_400_000) + 1;
    const dates = Array.from({ length: Math.max(span, 0) }, (_, i) => addDays(period.from, i)).filter(d => d >= first);
    const day$$: UsageTrendDay[] = dates.map(date => {
        const isToday = date === today;
        const aws = scenario !== 'newCloud' && date <= addDays(today, -2);
        const spike = date === addDays(today, -3) || date.endsWith('-09');
        const hours = Array.from({ length: isToday ? nowHour + 1 : 24 }, (_, h) => ({
            hour: `${date}T${String(h).padStart(2, '0')}`,
            group$: hourAmounts(date, h, scenario, spike),
        }));
        const group$ = sumAmounts(hours.map(hour => hour.group$));
        const line$$ = (Object.keys(LINE_SPLIT) as SpendGroupKey[]).flatMap(key =>
            LINE_SPLIT[key].map(([lineKey, share]) => ({
                ...(LINE_META[lineKey] ?? { key: lineKey, useType: '', services: [], quantity: 0 }),
                price$: usd(+(priceValue(group$[key]) * share).toFixed(5)),
            }))
        );
        return {
            date,
            source: aws ? 'aws' : 'usage',
            estimated: aws && date === addDays(today, -2) ? 1 : undefined,
            group$,
            hour$$: date >= hourlyFrom ? hours : [],
            line$$,
        };
    });
    const isCurrentMonth = period.from === `${today.slice(0, 7)}-01` && period.to === today;
    const spent = day$$.reduce((sum, d) => sum + amountTotal(d.group$), 0);
    const monthDays = Number(monthPeriod(today.slice(0, 7)).to.slice(8));
    return {
        from: period.from,
        to: period.to,
        hourlyFrom,
        day$$,
        forecastPrice$:
            isCurrentMonth && day$$.length ? usd(+((spent / day$$.length) * monthDays).toFixed(4)) : undefined,
        calib$: calibOf(scenario),
    };
};

const monthTrendOf = (scenario: CloudUsageDemoScenario, period: UsagePeriod): UsageTrend => {
    const days = trendOf(scenario, period).day$$;
    const months = [...new Set(days.map(d => d.date.slice(0, 7)))];
    return {
        grain: 'month',
        from: period.from,
        to: period.to,
        hourlyFrom: addDays(todayKst(), -(HOURLY_KEEP_DAYS - 1)),
        day$$: [],
        month$$: months.map(month => {
            const inMonth = days.filter(d => d.date.startsWith(month));
            const lines = inMonth.flatMap(d => d.line$$);
            return {
                month,
                source: inMonth.every(d => d.source === 'aws') ? 'aws' : 'mixed',
                group$: sumAmounts(inMonth.map(d => d.group$)),
                line$$: [...new Set(lines.map(l => l.key))].map(key => {
                    const same = lines.filter(l => l.key === key);
                    const total = same.reduce((sum, l) => sum + (l.price$.double ?? 0), 0);
                    return { ...same[0], price$: usd(+total.toFixed(4)) };
                }),
            };
        }),
        calib$: calibOf(scenario),
    };
};

export const isCloudUsageDemo = (): boolean => new URLSearchParams(window.location.search).has('demo');

const readScenario = (): CloudUsageDemoScenario =>
    (new URLSearchParams(window.location.search).get('demo') as CloudUsageDemoScenario | null) || 'ok';

export const fetchCloudUsageDemo = async (cloudId: string, period: UsagePeriod): Promise<CloudUsageView> => {
    const month = period.to.slice(0, 7);
    const scenario = readScenario();
    await new Promise(resolve => setTimeout(resolve, 400));
    if (scenario === 'notReady') throw Object.assign(new Error('409 CONFLICT - cloud not ready'), { status: 409 });
    if (scenario === 'failed') throw Object.assign(new Error('502 BAD GATEWAY'), { status: 502 });
    return {
        cloudId,
        workspaceId: 'W-demo',
        month,
        estimated: 1,
        priceBasis: 'aws-unblended',
        scope: 'account',
        cost$: cost(month, scenario),
        metric$: metric(scenario),
        trend$:
            scenario === 'empty' || scenario === 'unavailable'
                ? undefined
                : period.grain === 'month'
                  ? monthTrendOf(scenario, period)
                  : trendOf(scenario, period),
    };
};
