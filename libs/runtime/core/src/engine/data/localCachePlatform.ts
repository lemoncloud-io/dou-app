import type { DbPort } from '@chatic/data-local';

import { runtimeInstance } from '../runtimeInstance';

export interface ILocalCachePlatform {
    configure(ports: DbPort): void;
    ports(): DbPort;
}

export const localCachePlatform: ILocalCachePlatform = {
    configure(ports: DbPort): void {
        runtimeInstance().db = ports;
    },

    ports(): DbPort {
        const configured = runtimeInstance().db;
        if (!configured) {
            throw new Error(
                '[data] the local cache ports were used before any were configured — the entry point has to pass ' +
                    '`db` to createRuntime() before the data graph is built.'
            );
        }
        return configured;
    },
};
