import { logger } from '@chatic/logger';
import { PLAIN_SESSION_IN_VAULT_KEY, PLAIN_SESSION_SYNCED_KEY, SESSION_KEYS, SIGN_OUT_KEEPS } from '@chatic/session';

import type { KeyValueStore } from '@chatic/storage-compose';

export interface SessionVault {
    get(key: string): string | null;
    tryWrite(set: Record<string, string>, remove: readonly string[]): Promise<boolean>;
}

export interface SessionPlainVaultOptions {
    vault: SessionVault;
    plain: KeyValueStore;
}

export type SessionPlainSettle = 'moved' | 'reconciled' | 'unchanged' | 'refused';

export interface SessionPlainStore extends KeyValueStore {
    settle(): Promise<SessionPlainSettle>;
    forget(): void;
}

const PLAIN_SESSION_KEYS: readonly string[] = SESSION_KEYS.plain;
const IS_SESSION: ReadonlySet<string> = new Set(PLAIN_SESSION_KEYS);
const KEPT_AT_SIGN_OUT: ReadonlySet<string> = new Set(SIGN_OUT_KEEPS);

const digest = (value: string | null): string | null => {
    if (value === null) return null;
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < value.length; i++) {
        const code = value.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 2654435761);
        h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};

const readSynced = (plain: KeyValueStore): Record<string, string | null> | null => {
    const raw = plain.get(PLAIN_SESSION_SYNCED_KEY);
    if (raw === null) return null;
    try {
        const parsed: unknown = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, string | null>)
            : null;
    } catch {
        return null;
    }
};

export const isSessionPlainStore = (store: KeyValueStore): store is SessionPlainStore =>
    typeof (store as Partial<SessionPlainStore>).settle === 'function';

export const forgetSignedOutSession = (store: SessionPlainStore): void => {
    PLAIN_SESSION_KEYS.filter(key => !KEPT_AT_SIGN_OUT.has(key)).forEach(key => store.remove(key));
    store.forget();
};

export const sessionPlainVault = ({ vault, plain }: SessionPlainVaultOptions): SessionPlainStore => {
    const pending = new Map<string, string | null>();
    let degraded = false;
    const moved = (): boolean => !degraded && vault.get(PLAIN_SESSION_IN_VAULT_KEY) === '1';

    const recordSynced = (entries: Record<string, string | null>): void => {
        plain.set(PLAIN_SESSION_SYNCED_KEY, JSON.stringify({ ...(readSynced(plain) ?? {}), ...entries }));
    };

    const writePlain = (key: string, value: string | null): void => {
        if (value === null) plain.remove(key);
        else plain.set(key, value);
    };

    const write = (key: string, value: string | null): void => {
        writePlain(key, value);
        if (!moved()) return;
        pending.set(key, value);
        const fallBack = (reason: string): void => {
            if (degraded) return;
            degraded = true;
            logger.warn('session.plain_vault_write_refused', 'a session key stays in the plain store for this run', {
                data: { key, reason },
            });
        };
        void vault
            .tryWrite(value === null ? {} : { [key]: value }, value === null ? [key] : [])
            .then(written => {
                if (pending.get(key) === value) pending.delete(key);
                if (written) recordSynced({ [key]: digest(value) });
                else fallBack('refused');
            })
            .catch(() => fallBack('error'));
    };

    const vaultValue = (key: string): string | null => (pending.has(key) ? (pending.get(key) ?? null) : vault.get(key));

    const syncPlainToVault = (): void => {
        const merged = PLAIN_SESSION_KEYS.map(key => [key, vault.get(key)] as const);
        merged.forEach(([key, value]) => writePlain(key, value));
        plain.set(
            PLAIN_SESSION_SYNCED_KEY,
            JSON.stringify(Object.fromEntries(merged.map(([key, value]) => [key, digest(value)])))
        );
    };

    return {
        get: key => (IS_SESSION.has(key) && moved() ? vaultValue(key) : plain.get(key)),
        set: (key, value) => (IS_SESSION.has(key) ? write(key, value) : plain.set(key, value)),
        remove: key => (IS_SESSION.has(key) ? write(key, null) : plain.remove(key)),
        clear: () => {
            PLAIN_SESSION_KEYS.forEach(key => write(key, null));
            plain.clear();
        },
        forget: () => {
            pending.clear();
            plain.remove(PLAIN_SESSION_SYNCED_KEY);
        },
        keys: () => {
            if (!moved()) return plain.keys();
            const inVault = PLAIN_SESSION_KEYS.filter(key => vaultValue(key) !== null);
            return [...plain.keys().filter(key => !IS_SESSION.has(key)), ...inVault];
        },
        settle: async () => {
            if (vault.get(PLAIN_SESSION_IN_VAULT_KEY) !== '1') {
                const set: Record<string, string> = {};
                for (const key of PLAIN_SESSION_KEYS) {
                    const value = plain.get(key);
                    if (value !== null && vault.get(key) === null) set[key] = value;
                }
                set[PLAIN_SESSION_IN_VAULT_KEY] = '1';
                if (!(await vault.tryWrite(set, []))) {
                    logger.warn(
                        'session.plain_vault_move_refused',
                        'the vault took no session keys; the next boot tries again'
                    );
                    return 'refused';
                }
                syncPlainToVault();
                return 'moved';
            }
            const recorded = readSynced(plain);
            if (!recorded) {
                logger.warn(
                    'session.plain_vault_record_missing',
                    'no synced record; the plain copies win where they hold a value'
                );
            }
            const synced = recorded ?? {};
            const set: Record<string, string> = {};
            const remove: string[] = [];
            for (const key of PLAIN_SESSION_KEYS) {
                const local = plain.get(key);
                if (local === vault.get(key)) continue;
                if (!(key in synced)) {
                    if (local !== null) set[key] = local;
                    continue;
                }
                if (digest(local) === synced[key]) continue;
                if (local === null) remove.push(key);
                else set[key] = local;
            }
            const changed = Object.keys(set).length + remove.length > 0;
            if (changed && !(await vault.tryWrite(set, remove))) {
                degraded = true;
                logger.warn(
                    'session.plain_vault_reconcile_refused',
                    'the vault took no reconciled session keys; this run reads the plain store',
                    {
                        data: { keys: [...Object.keys(set), ...remove] },
                    }
                );
                return 'refused';
            }
            syncPlainToVault();
            return changed ? 'reconciled' : 'unchanged';
        },
    };
};
