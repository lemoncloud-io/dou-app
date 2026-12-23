import { logger } from '@chatic/logger';

import { systemClock } from './clock';
import { allOpen, waitUntilOpen } from './gates';
import { clampToFloor, emptyBelow, nextWindow, sameRange, widen } from './ranges';
import type { BackfillClock, BackfillEngineDeps, BackfillPage, BackfillUnit, SeqRange } from './types';

type StepOutcome = 'paged' | 'failed' | 'done' | 'unlisted' | 'exhausted' | 'stopped';

export class BackfillEngine<U extends BackfillUnit = BackfillUnit> {
    private readonly clock: BackfillClock;
    private stopping: AbortController | null = null;
    private running: Promise<void> | null = null;

    constructor(private readonly deps: BackfillEngineDeps<U>) {
        this.clock = deps.clock ?? systemClock;
    }

    start(): () => void {
        this.stopping?.abort();
        const stopping = new AbortController();
        this.stopping = stopping;
        const stopScheduler = this.deps.scheduler.start(() => this.run(stopping.signal));
        return () => {
            stopScheduler();
            stopping.abort();
        };
    }

    run(signal: AbortSignal = new AbortController().signal): Promise<void> {
        if (this.running) return this.running;
        const run = this.walk(signal)
            .catch(error => {
                logger.warn('SYNC', '[BackfillEngine] run ended early', {
                    kind: this.deps.target.kind,
                    error: (error as Error)?.name,
                });
            })
            .finally(() => {
                if (this.running === run) this.running = null;
            });
        this.running = run;
        return run;
    }

    private async walk(signal: AbortSignal): Promise<void> {
        const { target, order, budget, options } = this.deps;
        const finished = new Set<string>();
        const failures = new Map<string, number>();
        let failuresInARow = 0;
        budget.startRun();

        while (!signal.aborted) {
            await this.untilOpen(signal);
            if (signal.aborted) return;
            const units = order.order(await target.listUnits()).filter(unit => !finished.has(unit.key));
            if (units.length === 0) return;

            for (const unit of units) {
                const outcome = await this.step(unit, signal);
                if (outcome === 'exhausted' || outcome === 'stopped') return;
                if (outcome === 'done') finished.add(unit.key);
                if (outcome === 'paged') {
                    failuresInARow = 0;
                    failures.delete(unit.key);
                }
                if (outcome === 'failed') {
                    failuresInARow += 1;
                    const ownFailures = (failures.get(unit.key) ?? 0) + 1;
                    failures.set(unit.key, ownFailures);
                    if (this.retryWait(ownFailures) >= options.get().retryMaxMs) finished.add(unit.key);
                    await this.clock.sleep(this.retryWait(failuresInARow), signal);
                }
            }
        }
    }

    private async step(unit: U, signal: AbortSignal): Promise<StepOutcome> {
        const { target, window, budget, progress } = this.deps;
        const top = target.head(unit);
        if (top < 1) return 'done';

        for (;;) {
            await this.untilOpen(signal);
            if (signal.aborted) return 'stopped';

            const floor = window.floor(unit, top);
            if (floor > top) return 'done';
            let stored = await progress.read(target.kind, unit.key);
            if (signal.aborted) return 'stopped';
            if (!clampToFloor(stored, floor)) {
                stored = emptyBelow(top);
                await progress.write(target.kind, unit.key, stored);
            }
            const asked = Math.max(1, Math.trunc(window.pageSize));
            const pageSize = Math.min(asked, target.maxPageSize ?? asked);
            const confirmed = clampToFloor(stored, floor) ?? emptyBelow(top);
            const next = nextWindow(confirmed, { floor, top, pageSize });
            if (!next) return 'done';

            if ((await target.readLocal(unit, next)).complete) {
                if (!(await this.confirm(unit, stored, next, floor, signal))) return 'done';
                continue;
            }

            const joinsFromAbove = next.low > confirmed.high;
            let rest = next;
            for (;;) {
                if (!(await budget.waitTurn(signal))) return 'exhausted';
                const page = await this.fetch(unit, rest, signal);
                if (typeof page === 'string') return page;
                const low = page.reachedStart ? floor : Math.max(rest.low, page.coveredLow ?? rest.low);
                if (low > rest.high) return 'failed';
                if (joinsFromAbove && low > rest.low) {
                    rest = { low: rest.low, high: low - 1 };
                    continue;
                }
                const kept = await this.confirm(unit, stored, { low, high: next.high }, floor, signal);
                return kept ? 'paged' : 'done';
            }
        }
    }

    private async fetch(
        unit: U,
        window: SeqRange,
        signal: AbortSignal
    ): Promise<BackfillPage | 'failed' | 'unlisted' | 'stopped'> {
        const { target, budget } = this.deps;
        const release = await budget.take();
        try {
            const refusal = await this.untilReady(unit, signal);
            return refusal ?? (await target.fetchRemote(unit, window));
        } catch (error) {
            logger.info('SYNC', '[BackfillEngine] page failed', {
                kind: target.kind,
                unit: unit.key,
                error: (error as Error)?.name,
            });
            return 'failed';
        } finally {
            release();
        }
    }

    private async confirm(
        unit: U,
        before: SeqRange | null,
        added: SeqRange,
        floor: number,
        signal: AbortSignal
    ): Promise<boolean> {
        const { target, progress } = this.deps;
        if (signal.aborted || !(await this.isListed(unit))) return false;
        const now = await progress.read(target.kind, unit.key);
        if (signal.aborted || !sameRange(before, now)) return false;
        const widened = widen(clampToFloor(now, floor), added);
        await progress.write(target.kind, unit.key, widened);
        return true;
    }

    private async untilReady(unit: U, signal: AbortSignal): Promise<'unlisted' | 'stopped' | null> {
        for (;;) {
            await this.untilOpen(signal);
            const isListed = await this.isListed(unit);
            if (signal.aborted) return 'stopped';
            if (!isListed) return 'unlisted';
            if (allOpen(this.deps.gates)) return null;
        }
    }

    private async isListed(unit: U): Promise<boolean> {
        return (await this.deps.target.listUnits()).some(({ key }) => key === unit.key);
    }

    private untilOpen(signal: AbortSignal): Promise<void> {
        return waitUntilOpen(this.deps.gates, signal);
    }

    private retryWait(failures: number): number {
        const { retryInitialMs, retryMaxMs } = this.deps.options.get();
        return Math.min(retryMaxMs, retryInitialMs * 2 ** (failures - 1));
    }
}
