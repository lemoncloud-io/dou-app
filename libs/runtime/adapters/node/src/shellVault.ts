import { join } from 'node:path';

import {
    DEVICE_ID_KEY,
    PLAIN_SESSION_IN_VAULT_KEY,
    SESSION_KEYS,
    SIGN_OUT_KEEPS,
    type SessionKey,
} from '@chatic/session';
import type { KeyValueStore } from '@chatic/storage-compose';
import { FILE_STORE_NAMES, fileStore } from '@chatic/storage-file';
import { memoryStore } from '@chatic/storage-memory';

import type { NodeAdapter } from './adapters';

export type ShellVaultDecline = 'vault-unavailable' | 'vault-reset' | 'not-moved' | 'no-session';

export interface ShellVaultRead {
    status: 'available' | 'unavailable';
    reset?: true;
    values: Record<string, string>;
}

const RELAY_TOKEN_KEY: SessionKey = 'chatic-relay-token';
const PLAIN_SESSION_KEYS: readonly string[] = SESSION_KEYS.plain;
const IS_SESSION_PLAIN: ReadonlySet<string> = new Set(PLAIN_SESSION_KEYS);
const KEPT_AT_SIGN_OUT: ReadonlySet<string> = new Set([PLAIN_SESSION_IN_VAULT_KEY, ...SIGN_OUT_KEEPS]);

export const judgeShellVault = (read: ShellVaultRead): ShellVaultDecline | null => {
    if (read.status !== 'available') return 'vault-unavailable';
    if (read.reset) return 'vault-reset';
    if (read.values[PLAIN_SESSION_IN_VAULT_KEY] !== '1') return 'not-moved';
    if (!read.values[RELAY_TOKEN_KEY]) return 'no-session';
    return null;
};

export const readShellVaultDeviceId = (vault: KeyValueStore): string | null => vault.get(DEVICE_ID_KEY);

export const vaultSessionPlain = (vault: KeyValueStore, rest: KeyValueStore): KeyValueStore => {
    const storeOf = (key: string): KeyValueStore => (IS_SESSION_PLAIN.has(key) ? vault : rest);
    return {
        get: key => storeOf(key).get(key),
        set: (key, value) => storeOf(key).set(key, value),
        remove: key => storeOf(key).remove(key),
        clear: () => {
            PLAIN_SESSION_KEYS.forEach(key => vault.remove(key));
            rest.clear();
        },
        keys: () => [...rest.keys(), ...PLAIN_SESSION_KEYS.filter(key => vault.get(key) !== null)],
    };
};

export const vaultKeepingDevice = <S extends KeyValueStore>(vault: S): S => {
    const clear = (): void => {
        const kept = [...KEPT_AT_SIGN_OUT].flatMap(key => {
            const value = vault.get(key);
            return value === null ? [] : [[key, value] as const];
        });
        vault.clear();
        kept.forEach(([key, value]) => vault.set(key, value));
    };
    return new Proxy(vault, {
        get: (target, property) => {
            if (property === 'clear') return clear;
            const value: unknown = Reflect.get(target, property, target);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
};

export const storageShellVault = (vault: KeyValueStore, directory: string): NodeAdapter<'storage'> => {
    const secret = vaultKeepingDevice(vault);
    return {
        id: 'storage.shell-vault',
        port: 'storage',
        create: () => ({
            secret,
            plain: vaultSessionPlain(secret, fileStore(join(directory, FILE_STORE_NAMES.plain))),
            device: fileStore(join(directory, FILE_STORE_NAMES.device)),
            tab: memoryStore(),
        }),
    };
};
