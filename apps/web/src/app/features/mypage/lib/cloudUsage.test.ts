import {
    fixMonthRange,
    lineGroups,
    fixPeriod,
    monthCount,
    monthOf,
    monthPeriod,
    monthRangePeriod,
    shiftMonthRange,
    shiftPeriod,
    spendGroups,
    todayKst,
    weekPeriod,
    type UsageCost,
} from './cloudUsage';

const usd = (double: number) => ({ currency: 'USD', millis: Math.round(double * 1000), double });

describe('spendGroups', () => {
    it('regroups lines by what they pay for, largest first, and keeps unlisted cost as other', () => {
        const cost: UsageCost = {
            status: 'ok',
            from: '2026-11-01',
            to: '2026-11-30',
            days: 30,
            currency: 'USD',
            totalPrice$: usd(10),
            day$$: [],
            bucket$$: [
                {
                    bucket: 'storage',
                    price$: usd(6),
                    line$$: [
                        { key: 'log.ingest', useType: 'a', services: ['logs'], quantity: 1, price$: usd(5) },
                        { key: 'ddb.read', useType: 'b', services: ['dynamodb'], quantity: 1, price$: usd(1) },
                    ],
                },
                {
                    bucket: 'compute',
                    price$: usd(3),
                    line$$: [
                        { key: 'lambda.duration', useType: 'c', services: ['lambda'], quantity: 1, price$: usd(2) },
                        { key: 'ddb.write', useType: 'd', services: ['dynamodb'], quantity: 1, price$: usd(1) },
                    ],
                },
            ],
        };
        const groups = spendGroups(cost);
        expect(groups.map(g => [g.key, g.price])).toEqual([
            ['logs', 5],
            ['dataAccess', 2],
            ['functions', 2],
            ['other', 1],
        ]);
        expect(groups[1].lines.map(l => l.key)).toEqual(['ddb.read', 'ddb.write']);
    });
});

describe('usage periods', () => {
    it('builds week and month ranges in KST days', () => {
        expect(weekPeriod('2026-12-02')).toEqual({ from: '2026-11-26', to: '2026-12-02' });
        expect(monthPeriod('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
        expect(monthOf('2026-01-15', -1)).toBe('2025-12');
        expect(todayKst(Date.parse('2026-12-01T15:30:00Z'))).toBe('2026-12-02');
    });
});

describe('fixPeriod and shiftPeriod', () => {
    const today = '2026-12-02';
    it('keeps a valid range', () => {
        expect(fixPeriod({ from: '2026-11-26', to: '2026-12-02' }, 'from', today)).toEqual({
            period: { from: '2026-11-26', to: '2026-12-02' },
            fix: 'none',
        });
    });
    it('moves the other end when the order flips', () => {
        expect(fixPeriod({ from: '2026-12-01', to: '2026-11-20' }, 'to', today).period).toEqual({
            from: '2026-11-20',
            to: '2026-11-20',
        });
        expect(fixPeriod({ from: '2026-11-25', to: '2026-11-20' }, 'from', today).fix).toBe('reordered');
    });
    it('trims past the longest range from the end that did not move', () => {
        expect(fixPeriod({ from: '2026-09-01', to: '2026-12-02' }, 'from', today)).toEqual({
            period: { from: '2026-09-01', to: '2026-10-01' },
            fix: 'trimmed',
        });
        expect(fixPeriod({ from: '2026-09-01', to: '2026-12-02' }, 'to', today).period).toEqual({
            from: '2026-11-02',
            to: '2026-12-02',
        });
    });
    it('never goes past today', () => {
        expect(fixPeriod({ from: '2026-11-30', to: '2026-12-09' }, 'to', today).period.to).toBe(today);
        expect(shiftPeriod({ from: '2026-11-26', to: '2026-12-02' }, 1, today)).toEqual({
            from: '2026-11-26',
            to: '2026-12-02',
        });
        expect(shiftPeriod({ from: '2026-11-26', to: '2026-12-02' }, -1, today)).toEqual({
            from: '2026-11-19',
            to: '2026-11-25',
        });
    });
});

describe('month ranges', () => {
    it('fixes order, length, and future months', () => {
        expect(fixMonthRange({ from: '2026-01', to: '2026-12' }, 'from', '2026-12')).toEqual({
            range: { from: '2026-01', to: '2026-12' },
            fix: 'none',
        });
        expect(fixMonthRange({ from: '2025-06', to: '2026-12' }, 'from', '2026-12').range).toEqual({
            from: '2025-06',
            to: '2026-05',
        });
        expect(fixMonthRange({ from: '2026-09', to: '2026-07' }, 'to', '2026-12').range).toEqual({
            from: '2026-07',
            to: '2026-07',
        });
        expect(monthCount({ from: '2025-12', to: '2026-02' })).toBe(3);
        expect(shiftMonthRange({ from: '2026-07', to: '2026-12' }, -1, '2026-12')).toEqual({
            from: '2026-01',
            to: '2026-06',
        });
        expect(monthRangePeriod({ from: '2026-07', to: '2026-12' }, '2026-12-02')).toEqual({
            from: '2026-07-01',
            to: '2026-12-02',
            grain: 'month',
        });
    });
});

describe('the history floor', () => {
    const today = '2026-12-09';
    const earliest = '2025-12-09';

    it('stops a day range from stepping before the floor and keeps its length', () => {
        expect(shiftPeriod({ from: '2025-12-10', to: '2025-12-16' }, -1, today, earliest)).toEqual({
            from: '2025-12-09',
            to: '2025-12-15',
        });
    });

    it('stops a month range from stepping before the floor month', () => {
        expect(shiftMonthRange({ from: '2026-01', to: '2026-06' }, -1, '2026-12', '2025-12')).toEqual({
            from: '2025-12',
            to: '2026-05',
        });
    });

    it('starts a month period no earlier than the floor day', () => {
        expect(monthRangePeriod({ from: '2025-12', to: '2026-05' }, today, earliest)).toEqual({
            from: '2025-12-09',
            to: '2026-05-31',
            grain: 'month',
        });
    });
});

describe('lineGroups', () => {
    const price = (double: number) => ({ currency: 'USD', millis: Math.round(double * 1000), double });

    it('merges the same line across days, keeping every service and the mixed flag', () => {
        const groups = lineGroups([
            { key: 'queue.requests', useType: 'R', services: ['sqs'], quantity: 10, price$: price(0.01) },
            { key: 'queue.requests', useType: 'R', services: ['sns'], mixed: 1, quantity: 5, price$: price(0.02) },
        ]);
        const line = groups.flatMap(g => g.lines).find(l => l.key === 'queue.requests');

        expect(line).toMatchObject({ services: ['sqs', 'sns'], mixed: 1, quantity: 15 });
        expect(line?.price$.double).toBeCloseTo(0.03);
    });

    it('keeps lines without a key apart by their use type', () => {
        const groups = lineGroups([
            { key: '', useType: 'A', services: [], quantity: 1, price$: price(0.01) },
            { key: '', useType: 'B', services: [], quantity: 1, price$: price(0.02) },
        ]);

        expect(
            groups
                .flatMap(g => g.lines)
                .map(l => l.useType)
                .sort()
        ).toEqual(['A', 'B']);
    });
});
