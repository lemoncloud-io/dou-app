import type { RuntimeStorePorts } from '@chatic/ports';
import type { KeyValueStore } from '@chatic/storage-compose';

import { runtimeInstance } from '../runtimeInstance';

export type { RuntimeStorePorts };

export const runtimeStores = {
    device(): KeyValueStore {
        const ports = runtimeInstance().stores;
        if (!ports) {
            throw new Error(
                "[runtime-core] the runtime's device store was used before it was configured — the entry point " +
                    'has to pass `storage.device` to createRuntime().'
            );
        }
        return ports.device;
    },
    configure(next: RuntimeStorePorts): void {
        runtimeInstance().stores = next;
    },
    reset(): void {
        runtimeInstance().stores = null;
    },
};
