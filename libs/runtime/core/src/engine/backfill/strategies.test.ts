import { config } from '@chatic/config';

import { createConfigBackfillOptions } from './configOptions';
import { ForegroundGate, SocketVerifiedGate } from './gates';
import { ForegroundPeriodicScheduler, localDay } from './strategies';
import type { BackfillOptions } from './types';

describe('ForegroundPeriodicScheduler', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    const setUp = () => {
        const verified = new SocketVerifiedGate(false);
        const foreground = new ForegroundGate(true);
        let options = { runEveryMs: 1000 } as BackfillOptions;
        let changed: () => void = () => undefined;
        const run = jest.fn().mockResolvedValue(undefined);
        const scheduler = new ForegroundPeriodicScheduler([verified, foreground], {
            get: () => options,
            subscribe: listener => {
                changed = listener;
                return () => undefined;
            },
        });
        const change = (runEveryMs: number) => {
            options = { runEveryMs } as BackfillOptions;
            changed();
        };
        return { verified, foreground, run, change, stop: scheduler.start(run) };
    };

    it('runs when the socket verifies, when the app comes back, and on the period between', () => {
        const { verified, foreground, run } = setUp();
        expect(run).not.toHaveBeenCalled();

        verified.set(true);
        expect(run).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(2000);
        expect(run).toHaveBeenCalledTimes(3);

        foreground.set(false);
        jest.advanceTimersByTime(5000);
        expect(run).toHaveBeenCalledTimes(3);
        foreground.set(true);
        expect(run).toHaveBeenCalledTimes(4);
    });

    it('follows a changed period and stops when told', () => {
        const { verified, run, change, stop } = setUp();
        verified.set(true);

        change(100);
        jest.advanceTimersByTime(300);
        expect(run).toHaveBeenCalledTimes(4);

        stop();
        jest.advanceTimersByTime(1000);
        verified.set(false);
        verified.set(true);
        expect(run).toHaveBeenCalledTimes(4);
    });
});

describe('createConfigBackfillOptions', () => {
    afterEach(() => jest.restoreAllMocks());

    it('reads the shared keys and the keys of its own kind', () => {
        const get = jest
            .spyOn(config, 'get')
            .mockImplementation(((key: string) => (key.endsWith('.enabled') ? true : key.length)) as never);

        const options = createConfigBackfillOptions('chat').get();

        expect(options.enabled).toBe(true);
        expect(get.mock.calls.map(([key]) => key).sort()).toEqual([
            'sync.backfill.chat.depth',
            'sync.backfill.chat.enabled',
            'sync.backfill.chat.pageSize',
            'sync.backfill.dailyPages',
            'sync.backfill.intervalMs',
            'sync.backfill.pagesPerRun',
            'sync.backfill.retryInitialMs',
            'sync.backfill.retryMaxMs',
            'sync.backfill.runEveryMs',
        ]);
    });

    it('stays off when the settings cannot be read', () => {
        jest.spyOn(config, 'get').mockReturnValue(undefined as never);

        expect(createConfigBackfillOptions('chat').get().enabled).toBe(false);
    });
});

describe('localDay', () => {
    it('names the day on the device clock', () => {
        expect(localDay(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
    });
});
