import { BackfillEngine } from './BackfillEngine';
import { EnabledGate, ForegroundGate, NotSwitchingGate, SocketVerifiedGate, UserFeedIdleGate } from './gates';
import { FixedDepth, IntervalAndDailyBudget, RecentActivityFirst } from './strategies';
import type {
    BackfillClock,
    BackfillOptions,
    BackfillOptionsSource,
    BackfillPage,
    BackfillProgressStore,
    BackfillTarget,
    BackfillUnit,
    BackfillUsageStore,
    SeqRange,
} from './types';

jest.mock('@chatic/logger', () => ({ logger: { info: jest.fn(), warn: jest.fn() } }));

interface FakeUnit extends BackfillUnit {
    top: number;
}

const windowOf = ({ low, high }: SeqRange) => `${low}-${high}`;

class FakeBackfillTarget implements BackfillTarget<FakeUnit> {
    readonly fetched: string[] = [];
    readonly localReads: string[] = [];
    readonly cached = new Map<string, Set<number>>();
    readonly serverMissing = new Set<number>();
    startNo = 1;
    onFetch: (unit: FakeUnit, window: SeqRange) => void | Promise<void> = () => undefined;

    constructor(
        public units: FakeUnit[],
        readonly kind = 'fake'
    ) {}

    cache(key: string, low: number, high: number): this {
        const rows = this.cached.get(key) ?? new Set<number>();
        for (let no = low; no <= high; no += 1) rows.add(no);
        this.cached.set(key, rows);
        return this;
    }

    async listUnits(): Promise<FakeUnit[]> {
        return this.units;
    }

    head(unit: FakeUnit): number {
        return unit.top;
    }

    async readLocal(unit: FakeUnit, window: SeqRange): Promise<{ complete: boolean }> {
        this.localReads.push(`${unit.key}:${windowOf(window)}`);
        const rows = this.cached.get(unit.key) ?? new Set<number>();
        for (let no = window.low; no <= window.high; no += 1) if (!rows.has(no)) return { complete: false };
        return { complete: true };
    }

    async fetchRemote(unit: FakeUnit, window: SeqRange): Promise<BackfillPage> {
        this.fetched.push(`${unit.key}:${windowOf(window)}`);
        await this.onFetch(unit, window);
        for (let no = Math.max(window.low, this.startNo); no <= window.high; no += 1) {
            if (!this.serverMissing.has(no)) this.cache(unit.key, no, no);
        }
        return { reachedStart: window.low <= this.startNo };
    }
}

class MemoryStore implements BackfillProgressStore, BackfillUsageStore {
    readonly ranges = new Map<string, SeqRange>();
    readonly used = new Map<string, number>();
    read(kind: string, key: string): Promise<never> {
        const range = this.ranges.get(`${kind}/${key}`);
        return Promise.resolve((range ?? this.used.get(`${kind}/${key}`) ?? null) as never);
    }
    async write(kind: string, key: string, range: SeqRange): Promise<void> {
        this.ranges.set(`${kind}/${key}`, range);
    }
    async forget(kind: string, key?: string): Promise<void> {
        this.ranges.delete(`${kind}/${key}`);
    }
    async add(kind: string, day: string): Promise<number> {
        const next = (this.used.get(`${kind}/${day}`) ?? 0) + 1;
        this.used.set(`${kind}/${day}`, next);
        return next;
    }
}

const DEFAULTS: BackfillOptions = {
    enabled: true,
    depth: 1000,
    pageSize: 50,
    intervalMs: 5000,
    pagesPerRun: 1000,
    runEveryMs: 600_000,
    dailyPages: 1000,
    retryInitialMs: 2000,
    retryMaxMs: 30_000,
};

const optionsOf = (over: Partial<BackfillOptions> = {}) => {
    let value = { ...DEFAULTS, ...over };
    const listeners = new Set<() => void>();
    return {
        get: () => value,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        change: (next: Partial<BackfillOptions>) => {
            value = { ...value, ...next };
            listeners.forEach(listener => listener());
        },
    } satisfies BackfillOptionsSource & { change: unknown };
};

const jumpingClock = () => {
    let now = new Date(2026, 11, 22, 12).getTime();
    const waits: number[] = [];
    return {
        waits,
        now: () => now,
        sleep: async (ms: number) => {
            if (ms <= 0) return;
            waits.push(ms);
            now += ms;
        },
        jump: (ms: number) => {
            now += ms;
        },
    } satisfies BackfillClock & { waits: number[]; jump: (ms: number) => void };
};

const setUp = (target: FakeBackfillTarget, over: Partial<BackfillOptions> = {}, store = new MemoryStore()) => {
    const options = optionsOf(over);
    const clock = jumpingClock();
    const gates = {
        verified: new SocketVerifiedGate(true),
        notSwitching: new NotSwitchingGate(true),
        foreground: new ForegroundGate(true),
    };
    let busy = false;
    const busyListeners = new Set<() => void>();
    const activity = {
        isBusy: () => busy,
        subscribe: (listener: () => void) => {
            busyListeners.add(listener);
            return () => busyListeners.delete(listener);
        },
    };
    const engine = new BackfillEngine<FakeUnit>({
        target,
        order: new RecentActivityFirst(),
        window: new FixedDepth(options),
        gates: [...Object.values(gates), new UserFeedIdleGate(activity), new EnabledGate(options)],
        budget: new IntervalAndDailyBudget(target.kind, store, options, clock),
        progress: store,
        scheduler: { start: () => () => undefined },
        options,
        clock,
    });
    const setBusy = (next: boolean) => {
        busy = next;
        busyListeners.forEach(listener => listener());
    };
    return { engine, options, clock, gates, store, setBusy };
};

const settle = async () => {
    for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
};

describe('BackfillEngine — which windows it asks the server for', () => {
    it('asks nothing for windows the cache already holds, and confirms them', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 200 }]).cache('a', 1, 200);
        const { engine, store, clock } = setUp(target);

        await engine.run();

        expect(target.fetched).toEqual([]);
        expect(clock.waits).toEqual([]);
        expect(store.ranges.get('fake/a')).toEqual({ low: 1, high: 200 });
    });

    it('fetches only the windows that touch a hole in the middle', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 1230 }]).cache('a', 900, 1000).cache('a', 1200, 1230);
        const { engine, store } = setUp(target, { depth: 331 });

        await engine.run();

        expect(target.fetched).toEqual(['a:1181-1230', 'a:1131-1180', 'a:1081-1130', 'a:1031-1080', 'a:981-1030']);
        expect(store.ranges.get('fake/a')).toEqual({ low: 900, high: 1230 });
    });

    it('counts a window the server answered with missing rows as confirmed', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 50 }]);
        for (let no = 1; no <= 50; no += 1) target.serverMissing.add(no);
        const { engine, store } = setUp(target);

        await engine.run();
        await engine.run();

        expect(target.fetched).toEqual(['a:1-50']);
        expect(target.localReads).toEqual(['a:1-50']);
        expect(store.ranges.get('fake/a')).toEqual({ low: 1, high: 50 });
    });

    it('checks new numbers above the confirmed range before going further down', async () => {
        const store = new MemoryStore();
        store.ranges.set('fake/a', { low: 401, high: 500 });
        const target = new FakeBackfillTarget([{ key: 'a', top: 580 }]);
        const { engine } = setUp(target, { depth: 230 }, store);

        await engine.run();

        expect(target.fetched).toEqual(['a:501-550', 'a:551-580', 'a:351-400']);
        expect(store.ranges.get('fake/a')).toEqual({ low: 351, high: 580 });
    });

    it('never stores a low end under the floor', async () => {
        const store = new MemoryStore();
        store.ranges.set('fake/a', { low: 1, high: 1000 });
        const target = new FakeBackfillTarget([{ key: 'a', top: 1100 }]);
        const { engine } = setUp(target, {}, store);

        await engine.run();

        expect(store.ranges.get('fake/a')).toEqual({ low: 101, high: 1100 });
    });

    it('starts over when the confirmed range has fallen under the floor', async () => {
        const store = new MemoryStore();
        store.ranges.set('fake/a', { low: 1, high: 50 });
        const target = new FakeBackfillTarget([{ key: 'a', top: 300 }]);
        const { engine } = setUp(target, { depth: 100 }, store);

        await engine.run();

        expect(target.fetched).toEqual(['a:251-300', 'a:201-250']);
    });

    it('ends a unit once the server says it reached the start', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 900 }]);
        target.startNo = 830;
        const { engine, store } = setUp(target);

        await engine.run();
        await engine.run();

        expect(target.fetched).toEqual(['a:851-900', 'a:801-850']);
        expect(store.ranges.get('fake/a')).toEqual({ low: 1, high: 900 });
    });

    it('confirms only what a shorter server page covered', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const fetchRemote = jest
            .spyOn(target, 'fetchRemote')
            .mockResolvedValueOnce({ reachedStart: false, coveredLow: 81 })
            .mockResolvedValue({ reachedStart: true });
        const { engine } = setUp(target);

        await engine.run();

        expect(fetchRemote.mock.calls.map(([, window]) => windowOf(window))).toEqual(['51-100', '31-80']);
    });

    it('follows a shorter page down to the confirmed range before it stores the join', async () => {
        const store = new MemoryStore();
        store.ranges.set('fake/a', { low: 1, high: 50 });
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const fetchRemote = jest
            .spyOn(target, 'fetchRemote')
            .mockResolvedValueOnce({ reachedStart: false, coveredLow: 81 })
            .mockResolvedValueOnce({ reachedStart: false, coveredLow: 51 });
        const { engine } = setUp(target, {}, store);

        await engine.run();

        expect(fetchRemote.mock.calls.map(([, window]) => windowOf(window))).toEqual(['51-100', '51-80']);
        expect(store.ranges.get('fake/a')).toEqual({ low: 1, high: 100 });
    });

    it('takes one page per unit in turn, most recent activity first', async () => {
        const target = new FakeBackfillTarget([
            { key: 'old', top: 100, activityAt: 1 },
            { key: 'new', top: 100, activityAt: 2 },
        ]);
        const { engine } = setUp(target);

        await engine.run();

        expect(target.fetched).toEqual(['new:51-100', 'old:51-100', 'new:1-50', 'old:1-50']);
    });

    it('never asks for more than the target allows, nor for an empty page', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 60 }]);
        Object.assign(target, { maxPageSize: 50 });
        await setUp(target, { pageSize: 500 }).engine.run();
        expect(target.fetched).toEqual(['a:11-60', 'a:1-10']);

        const tiny = new FakeBackfillTarget([{ key: 'a', top: 2 }]);
        await setUp(tiny, { pageSize: 0 }).engine.run();
        expect(tiny.fetched).toEqual(['a:2-2', 'a:1-1']);
    });
});

describe('BackfillEngine — when it holds back', () => {
    it.each(['verified', 'notSwitching', 'foreground'] as const)(
        'sends nothing while the %s gate is closed',
        async name => {
            const target = new FakeBackfillTarget([{ key: 'a', top: 50 }]);
            const { engine, gates } = setUp(target);
            gates[name].set(false);

            const run = engine.run();
            await settle();
            expect(target.fetched).toEqual([]);

            gates[name].set(true);
            await run;
            expect(target.fetched).toEqual(['a:1-50']);
        }
    );

    it('holds while a feed loads and while the backfill is switched off', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 50 }]);
        const { engine, options, setBusy } = setUp(target, { enabled: false });
        setBusy(true);

        const run = engine.run();
        await settle();
        setBusy(false);
        await settle();
        expect(target.fetched).toEqual([]);

        options.change({ enabled: true });
        await run;
        expect(target.fetched).toEqual(['a:1-50']);
    });

    it('lets the page in flight finish and holds the next one', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const { engine, gates, store } = setUp(target);
        target.onFetch = () => gates.foreground.set(false);

        void engine.run();
        await settle();

        expect(target.fetched).toEqual(['a:51-100']);
        expect(store.ranges.get('fake/a')).toEqual({ low: 51, high: 100 });
    });

    it('waits the interval between server pages', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 150 }]);
        const { engine, clock } = setUp(target);

        await engine.run();

        expect(target.fetched).toHaveLength(3);
        expect(clock.waits).toEqual([5000, 5000]);
    });

    it('stops at the run limit and at the daily limit, and starts a new day from zero', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 1000 }]);
        const { engine, clock } = setUp(target, { pagesPerRun: 2, dailyPages: 3 });

        await engine.run();
        expect(target.fetched).toHaveLength(2);
        await engine.run();
        expect(target.fetched).toHaveLength(3);
        await engine.run();
        expect(target.fetched).toHaveLength(3);

        clock.jump(24 * 60 * 60 * 1000);
        await engine.run();
        expect(target.fetched).toHaveLength(5);
    });

    it('follows a changed option from the next page', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const { engine, options, clock } = setUp(target);
        target.onFetch = () => options.change({ pageSize: 20, intervalMs: 100, depth: 80 });

        await engine.run();

        expect(target.fetched).toEqual(['a:51-100', 'a:31-50', 'a:21-30']);
        expect(clock.waits).toEqual([100, 100]);
    });
});

describe('BackfillEngine — failures and races', () => {
    it('keeps the progress where it was when a window fails, then asks for it again after a wait', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const { engine, store, clock } = setUp(target);
        const seen: (SeqRange | undefined)[] = [];
        let failures = 2;
        target.onFetch = () => {
            seen.push(store.ranges.get('fake/a'));
            if (target.fetched.length > 1 && failures-- > 0) throw new Error('refused');
        };

        await engine.run();

        expect(target.fetched).toEqual(['a:51-100', 'a:1-50', 'a:1-50', 'a:1-50']);
        expect(seen.slice(1)).toEqual(Array(3).fill({ low: 51, high: 100 }));
        expect(clock.waits).toEqual([5000, 2000, 3000, 4000, 1000]);
    });

    it('gives a unit up for the run once its wait reaches the ceiling, and goes on with the others', async () => {
        const target = new FakeBackfillTarget([
            { key: 'bad', top: 50, activityAt: 2 },
            { key: 'good', top: 50, activityAt: 1 },
        ]);
        target.onFetch = unit => {
            if (unit.key === 'bad') throw new Error('refused');
        };
        const { engine } = setUp(target, { retryInitialMs: 1000, retryMaxMs: 4000 });

        await engine.run();

        expect(target.fetched.filter(entry => entry.startsWith('bad'))).toHaveLength(3);
        expect(target.fetched).toContain('good:1-50');
    });

    it('writes nothing back for a unit that left the list while its page was on the way', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const { engine, store } = setUp(target);
        target.onFetch = () => {
            target.units = [];
        };

        await engine.run();

        expect(target.fetched).toHaveLength(1);
        expect(store.ranges.get('fake/a')).toEqual({ low: 101, high: 100 });
    });

    it('goes on in the same run with a unit that was off the list only when its turn came', async () => {
        const target = new FakeBackfillTarget([
            { key: 'a', top: 100 },
            { key: 'b', top: 100 },
        ]);
        const { engine, store } = setUp(target);
        const [a, b] = target.units;
        target.onFetch = () => {
            target.units = target.fetched.length === 1 ? [a] : [a, b];
        };

        await engine.run();

        expect(store.ranges.get('fake/a')).toEqual({ low: 1, high: 100 });
        expect(store.ranges.get('fake/b')).toEqual({ low: 1, high: 100 });
    });

    it('writes nothing back when the marks were cleared while a page was on the way', async () => {
        const store = new MemoryStore();
        store.ranges.set('fake/a', { low: 51, high: 100 });
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const { engine } = setUp(target, {}, store);
        target.onFetch = () => {
            store.ranges.clear();
        };

        await engine.run();

        expect(store.ranges.size).toBe(0);
    });

    it('writes nothing back when the marks were cleared during the first page of a room', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const { engine, store } = setUp(target);
        target.onFetch = () => store.ranges.clear();

        await engine.run();

        expect(target.fetched).toEqual(['a:51-100']);
        expect(store.ranges.size).toBe(0);
    });

    it.each([0, -5, 0.5])('fetches and writes nothing for a depth of %s', async depth => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 100 }]);
        const { engine, store } = setUp(target, { depth });
        const write = jest.spyOn(store, 'write');

        await engine.run();

        expect(target.fetched).toEqual([]);
        expect(write).not.toHaveBeenCalled();
    });

    it('waits when a gate closes while the page is being counted', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 50 }]);
        const { engine, store, gates } = setUp(target);
        const add = store.add.bind(store);
        jest.spyOn(store, 'add').mockImplementation(async (kind, day) => {
            gates.foreground.set(false);
            return add(kind, day);
        });

        const run = engine.run();
        await settle();
        expect(target.fetched).toEqual([]);

        gates.foreground.set(true);
        await run;
        expect(target.fetched).toEqual(['a:1-50']);
    });

    it('stops for good, and writes nothing, once it is told to stop', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 200 }]);
        const { engine, store } = setUp(target);
        const stopping = new AbortController();
        target.onFetch = () => stopping.abort();

        await engine.run(stopping.signal);

        expect(target.fetched).toHaveLength(1);
        expect(store.ranges.get('fake/a')).toEqual({ low: 201, high: 200 });
    });

    it('shares one run between callers that overlap', async () => {
        const target = new FakeBackfillTarget([{ key: 'a', top: 50 }]);
        const { engine } = setUp(target);

        await Promise.all([engine.run(), engine.run()]);

        expect(target.fetched).toEqual(['a:1-50']);
    });

    it('runs two kinds over one store without mixing their marks or usage', async () => {
        const store = new MemoryStore();
        const first = new FakeBackfillTarget([{ key: 'same', top: 50 }], 'first');
        const second = new FakeBackfillTarget([{ key: 'same', top: 100 }], 'second');

        await setUp(first, {}, store).engine.run();
        await setUp(second, {}, store).engine.run();

        expect(first.fetched).toHaveLength(1);
        expect(second.fetched).toHaveLength(2);
        expect(store.ranges.get('first/same')).toEqual({ low: 1, high: 50 });
        expect(store.ranges.get('second/same')).toEqual({ low: 1, high: 100 });
        expect([...store.used.values()]).toEqual([1, 2]);
    });
});
