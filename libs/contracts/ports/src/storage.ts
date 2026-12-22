export interface KeyValueStore {
    get(key: string): string | null;
    set(key: string, value: string): void;
    remove(key: string): void;
    clear(): void;
    keys(): string[];
}

export interface SessionStoragePorts {
    secret: KeyValueStore;
    plain: KeyValueStore;
}

export interface StoragePorts {
    secret: KeyValueStore;
    plain: KeyValueStore;
    device: KeyValueStore;
    tab: KeyValueStore;
}

export type StorageRole = keyof StoragePorts;
