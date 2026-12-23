import type { ForegroundSignal } from '@chatic/ports';

import { runtimeInstance } from '../runtimeInstance';

export type { ForegroundSignal };

export interface IForegroundPlatform {
    configure(signal: ForegroundSignal): void;
    ports(): ForegroundSignal;
}

export const foregroundPlatform: IForegroundPlatform = {
    configure(signal: ForegroundSignal): void {
        runtimeInstance().foreground = signal;
    },

    ports(): ForegroundSignal {
        const configured = runtimeInstance().foreground;
        if (!configured) {
            throw new Error(
                '[runtime-core] the foreground signal was used before it was configured — the entry point ' +
                    'has to pass `foreground` to createRuntime().'
            );
        }
        return configured;
    },
};
