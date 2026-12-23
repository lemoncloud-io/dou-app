export interface BackfillUnit {
    key: string;
    activityAt?: number;
}

export interface SeqRange {
    low: number;
    high: number;
}

export interface BackfillPage {
    reachedStart: boolean;
    coveredLow?: number;
}

export interface BackfillTarget<U extends BackfillUnit = BackfillUnit> {
    readonly kind: string;
    readonly maxPageSize?: number;
    listUnits(): Promise<U[]>;
    head(unit: U): number;
    readLocal(unit: U, window: SeqRange): Promise<{ complete: boolean }>;
    fetchRemote(unit: U, window: SeqRange): Promise<BackfillPage>;
}

export interface BackfillOrderStrategy {
    order<U extends BackfillUnit>(units: readonly U[]): U[];
}

export interface BackfillWindowPolicy {
    readonly pageSize: number;
    floor(unit: BackfillUnit, top: number): number;
}

export interface BackfillGate {
    isOpen(): boolean;
    subscribe(onChange: () => void): () => void;
}

export interface BackfillBudget {
    startRun(): void;
    waitTurn(signal: AbortSignal): Promise<boolean>;
    take(): Promise<() => void>;
}

export interface BackfillProgressStore {
    read(kind: string, unitKey: string): Promise<SeqRange | null>;
    write(kind: string, unitKey: string, range: SeqRange): Promise<void>;
    forget(kind: string, unitKey?: string): Promise<void>;
}

export interface BackfillUsageStore {
    read(kind: string, day: string): Promise<number>;
    add(kind: string, day: string): Promise<number>;
}

export interface BackfillScheduler {
    start(run: () => Promise<void>): () => void;
}

export interface BackfillOptions {
    enabled: boolean;
    depth: number;
    pageSize: number;
    intervalMs: number;
    pagesPerRun: number;
    runEveryMs: number;
    dailyPages: number;
    retryInitialMs: number;
    retryMaxMs: number;
}

export interface BackfillOptionsSource {
    get(): BackfillOptions;
    subscribe(onChange: () => void): () => void;
}

export interface BackfillClock {
    now(): number;
    sleep(ms: number, signal: AbortSignal): Promise<void>;
}

export interface BackfillEngineDeps<U extends BackfillUnit> {
    target: BackfillTarget<U>;
    order: BackfillOrderStrategy;
    window: BackfillWindowPolicy;
    gates: readonly BackfillGate[];
    budget: BackfillBudget;
    progress: BackfillProgressStore;
    scheduler: BackfillScheduler;
    options: BackfillOptionsSource;
    clock?: BackfillClock;
}
