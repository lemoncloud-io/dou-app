import type { KeyValueStore, SessionStoragePorts } from '@chatic/ports';

import type { StorageLike } from '../jsonSlot';

export type { SessionStoragePorts } from '@chatic/ports';

export type PortName = keyof SessionStoragePorts;

export interface ISessionStores {
    configure(ports: SessionStoragePorts): void;
    of(port: PortName): KeyValueStore;
}

export interface StoragePortPair {
    secret: StorageLike;
    plain: StorageLike;
}

export interface IRawSlot {
    read(): string | null;
    write(raw: string): void;
    clear(): void;
}
