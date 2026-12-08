import { join } from 'node:path';

import { PLAIN_SESSION_IN_VAULT_KEY, SESSION_KEYS, type SessionKey } from '@chatic/session';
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
const DEVICE_ID_KEY: SessionKey = 'chatic-device-id';
const PLAIN_SESSION_KEYS: readonly string[] = SESSION_KEYS.plain;
const IS_SESSION_PLAIN: ReadonlySet<string> = new Set(PLAIN_SESSION_KEYS);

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

export const storageShellVault = (vault: KeyValueStore, directory: string): NodeAdapter<'storage'> => ({
    id: 'storage.shell-vault',
    port: 'storage',
    create: () => ({
        secret: vault,
        plain: vaultSessionPlain(vault, fileStore(join(directory, FILE_STORE_NAMES.plain))),
        device: fileStore(join(directory, FILE_STORE_NAMES.device)),
        tab: memoryStore(),
    }),
});
