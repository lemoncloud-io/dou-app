import type { BackfillGate, BackfillOptionsSource } from './types';

export const allOpen = (gates: readonly BackfillGate[]): boolean => gates.every(gate => gate.isOpen());

export const watchGates = (gates: readonly BackfillGate[], onChange: () => void): (() => void) => {
    const stops = gates.map(gate => gate.subscribe(onChange));
    return () => stops.forEach(stop => stop());
};

export const waitUntilOpen = (gates: readonly BackfillGate[], signal: AbortSignal): Promise<void> =>
    new Promise(resolve => {
        if (signal.aborted || allOpen(gates)) {
            resolve();
            return;
        }
        const settle = () => {
            if (!signal.aborted && !allOpen(gates)) return;
            stop();
            signal.removeEventListener('abort', settle);
            resolve();
        };
        const stop = watchGates(gates, settle);
        signal.addEventListener('abort', settle);
    });

export class SwitchedGate implements BackfillGate {
    private readonly listeners = new Set<() => void>();

    constructor(private open = false) {}

    set(open: boolean): void {
        if (this.open === open) return;
        this.open = open;
        [...this.listeners].forEach(listener => listener());
    }

    isOpen(): boolean {
        return this.open;
    }

    subscribe(onChange: () => void): () => void {
        this.listeners.add(onChange);
        return () => this.listeners.delete(onChange);
    }
}

export class SocketVerifiedGate extends SwitchedGate {}

export class NotSwitchingGate extends SwitchedGate {}

export class ForegroundGate extends SwitchedGate {}

export class EnabledGate implements BackfillGate {
    constructor(private readonly options: BackfillOptionsSource) {}

    isOpen(): boolean {
        return this.options.get().enabled;
    }

    subscribe(onChange: () => void): () => void {
        return this.options.subscribe(onChange);
    }
}

export class UserFeedIdleGate implements BackfillGate {
    constructor(private readonly activity: { isBusy(): boolean; subscribe(onChange: () => void): () => void }) {}

    isOpen(): boolean {
        return !this.activity.isBusy();
    }

    subscribe(onChange: () => void): () => void {
        return this.activity.subscribe(onChange);
    }
}
