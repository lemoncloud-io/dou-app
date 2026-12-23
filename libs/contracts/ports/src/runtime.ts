import type { AuthPlatformPorts } from './auth';
import type { DbPort } from './db/table';
import type { KeyValueStore, SessionStoragePorts, StoragePorts } from './storage';
import type { TransportPlatformPorts } from './transport';

export interface ForegroundPort {
    read(): boolean;
    subscribe(listener: () => void): () => void;
}

export interface DeviceStorePort {
    device: KeyValueStore;
}

export type StoragePort = SessionStoragePorts & DeviceStorePort & Pick<StoragePorts, 'tab'>;
export type TransportPort = TransportPlatformPorts;
export type AuthPort = AuthPlatformPorts;
export type CachePort = DbPort;

export interface RuntimePorts {
    storage: StoragePort;
    transport: TransportPort;
    auth: AuthPort;
    db: DbPort;
    foreground: ForegroundPort;
}

export type ForegroundSignal = ForegroundPort;
export type RuntimeStorePorts = DeviceStorePort;

export type OptionalKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? K : never }[keyof T];

export type AllRequired<T> = [OptionalKeys<T>] extends [never] ? true : false;

export type ListsExactly<List extends readonly PropertyKey[], Names extends PropertyKey> = [
    Exclude<Names, List[number]>,
] extends [never]
    ? [Exclude<List[number], Names>] extends [never]
        ? true
        : false
    : false;

type Assert<T extends true> = T;

export type RuntimePortsAreRequired = Assert<AllRequired<RuntimePorts>>;
