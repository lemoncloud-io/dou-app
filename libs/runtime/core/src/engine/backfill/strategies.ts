import { systemClock } from './clock';
import { allOpen, watchGates } from './gates';
import type {
    BackfillBudget,
    BackfillClock,
    BackfillGate,
    BackfillOptionsSource,
    BackfillOrderStrategy,
    BackfillProgressStore,
    BackfillScheduler,
    BackfillUnit,
    BackfillUsageStore,
    BackfillWindowPolicy,
    SeqRange,
} from './types';

export class RecentActivityFirst implements BackfillOrderStrategy {
    order<U extends BackfillUnit>(units: readonly U[]): U[] {
        return [...units].sort((a, b) => (b.activityAt ?? 0) - (a.activityAt ?? 0));
    }
}

export class FixedDepth implements BackfillWindowPolicy {
    constructor(private readonly options: BackfillOptionsSource) {}

    get pageSize(): number {
        return this.options.get().pageSize;
    }

    floor(_unit: BackfillUnit, top: number): number {
        return Math.max(1, Math.ceil(top - this.options.get().depth + 1));
    }
}

export const localDay = (now: number): string => {
    const date = new Date(now);
    const two = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
};

export class IntervalAndDailyBudget implements BackfillBudget {
    private pagesThisRun = 0;
    private lastPageAt: number | null = null;

    constructor(
        private readonly kind: string,
        private readonly usage: BackfillUsageStore,
        private readonly options: BackfillOptionsSource,
        private readonly clock: BackfillClock = systemClock
    ) {}

    startRun(): void {
        this.pagesThisRun = 0;
    }

    async waitTurn(signal: AbortSignal): Promise<boolean> {
        if (!(await this.hasPageLeft())) return false;
        if (this.lastPageAt !== null) {
            await this.clock.sleep(this.lastPageAt + this.options.get().intervalMs - this.clock.now(), signal);
        }
        return this.hasPageLeft();
    }

    async take(): Promise<() => void> {
        this.pagesThisRun += 1;
        await this.usage.add(this.kind, localDay(this.clock.now()));
        return () => {
            this.lastPageAt = this.clock.now();
        };
    }

    private async hasPageLeft(): Promise<boolean> {
        const { pagesPerRun, dailyPages } = this.options.get();
        if (this.pagesThisRun >= pagesPerRun) return false;
        return (await this.usage.read(this.kind, localDay(this.clock.now()))) < dailyPages;
    }
}

export interface BackfillMarksPort {
    readBackfillRange(kind: string, unitKey: string): Promise<SeqRange | null>;
    writeBackfillRange(kind: string, unitKey: string, range: SeqRange): Promise<void>;
    forgetBackfill(kind: string, unitKey?: string): Promise<void>;
    readBackfillUsage(kind: string, day: string): Promise<number>;
    addBackfillUsage(kind: string, day: string): Promise<number>;
}

export class MetaProgressStore implements BackfillProgressStore {
    constructor(private readonly marks: BackfillMarksPort) {}

    read(kind: string, unitKey: string): Promise<SeqRange | null> {
        return this.marks.readBackfillRange(kind, unitKey);
    }

    write(kind: string, unitKey: string, range: SeqRange): Promise<void> {
        return this.marks.writeBackfillRange(kind, unitKey, range);
    }

    forget(kind: string, unitKey?: string): Promise<void> {
        return this.marks.forgetBackfill(kind, unitKey);
    }
}

export class MetaUsageStore implements BackfillUsageStore {
    constructor(private readonly marks: BackfillMarksPort) {}

    read(kind: string, day: string): Promise<number> {
        return this.marks.readBackfillUsage(kind, day);
    }

    add(kind: string, day: string): Promise<number> {
        return this.marks.addBackfillUsage(kind, day);
    }
}

export class ForegroundPeriodicScheduler implements BackfillScheduler {
    constructor(
        private readonly gates: readonly BackfillGate[],
        private readonly options: BackfillOptionsSource
    ) {}

    start(run: () => Promise<void>): () => void {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let open = false;
        let every = this.options.get().runEveryMs;
        const arm = () => {
            if (timer !== undefined) clearTimeout(timer);
            if (open && every > 0) timer = setTimeout(fire, every);
        };
        const fire = () => {
            arm();
            void run();
        };
        const follow = () => {
            const now = allOpen(this.gates);
            if (now === open) return;
            open = now;
            if (open) fire();
            else if (timer !== undefined) clearTimeout(timer);
        };
        const stopGates = watchGates(this.gates, follow);
        const stopOptions = this.options.subscribe(() => {
            const next = this.options.get().runEveryMs;
            if (next === every) return;
            every = next;
            arm();
        });
        follow();
        return () => {
            stopGates();
            stopOptions();
            if (timer !== undefined) clearTimeout(timer);
        };
    }
}
