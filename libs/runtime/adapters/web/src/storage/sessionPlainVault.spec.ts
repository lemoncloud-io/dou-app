import fc from 'fast-check';

import {
    DELEGATOR_ID_KEY,
    PLAIN_SESSION_IN_VAULT_KEY,
    PLAIN_SESSION_SYNCED_KEY,
    SESSION_KEYS,
    SIGN_OUT_KEEPS,
} from '@chatic/session';
import { MemoryStore } from '@chatic/storage-memory';

import { forgetSignedOutSession, sessionPlainVault, type SessionVault } from './sessionPlainVault';

const SELECTED = 'chatic-selected-cloud-id';
const DEVICE = 'chatic-device-id';
const PAIRED = 'chatic-paired-cloud-ids';
const APP_KEY = 'chatic-mentions';

class FakeVault implements SessionVault {
    readonly values = new Map<string, string>();
    refuse = false;
    get(key: string): string | null {
        return this.values.get(key) ?? null;
    }
    async tryWrite(set: Record<string, string>, remove: readonly string[]): Promise<boolean> {
        if (this.refuse) return false;
        Object.entries(set).forEach(([key, value]) => this.values.set(key, value));
        remove.forEach(key => this.values.delete(key));
        return true;
    }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0));

const boot = (vault: FakeVault, plain: MemoryStore) => sessionPlainVault({ vault, plain });

describe('sessionPlainVault', () => {
    const signOutInEngine = (vault: FakeVault): void => {
        const kept = new Set<string>([PLAIN_SESSION_IN_VAULT_KEY, ...SIGN_OUT_KEEPS]);
        [...vault.values.keys()].filter(key => !kept.has(key)).forEach(key => vault.values.delete(key));
    };

    const signedInPlain = (): MemoryStore => {
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        plain.set(PAIRED, '["p1"]');
        plain.set(DEVICE, 'd1');
        plain.set(DELEGATOR_ID_KEY, 'g1');
        return plain;
    };

    it('adopts the device id an engine made for an account the page never gave one, minting none', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        await boot(vault, plain).settle();
        vault.values.set(DEVICE, 'd-engine');
        const next = boot(vault, plain);
        await next.settle();
        expect(next.get(DEVICE)).toBe('d-engine');
        expect(plain.get(DEVICE)).toBe('d-engine');
    });

    it('does not bring back a session the engine signed out of, and keeps the device id', async () => {
        const vault = new FakeVault();
        const plain = signedInPlain();
        await boot(vault, plain).settle();
        signOutInEngine(vault);
        await boot(vault, plain).settle();
        expect(plain.get(SELECTED)).toBeNull();
        expect(plain.get(PAIRED)).toBeNull();
        expect(plain.get(DEVICE)).toBe('d1');
        expect(plain.get(DELEGATOR_ID_KEY)).toBeNull();
    });

    it('forgets a sign-out the page mirrored, so the next sign-in through the engine is not undone', async () => {
        const vault = new FakeVault();
        const plain = signedInPlain();
        await boot(vault, plain).settle();
        const mirrored = boot(vault, plain);
        signOutInEngine(vault);
        forgetSignedOutSession(mirrored);
        expect(plain.get(SELECTED)).toBeNull();
        expect(plain.get(PLAIN_SESSION_SYNCED_KEY)).toBeNull();
        expect(plain.get(DEVICE)).toBe('d1');
        expect(plain.get(DELEGATOR_ID_KEY)).toBeNull();
        vault.values.set(SELECTED, 'c9');
        await boot(vault, plain).settle();
        expect(vault.get(SELECTED)).toBe('c9');
        expect(plain.get(SELECTED)).toBe('c9');
    });

    it('reads the session keys from the plain store before they are moved', () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        vault.values.set(SELECTED, 'other');
        expect(boot(vault, plain).get(SELECTED)).toBe('c1');
    });

    it('moves the session keys into the vault once, keeps what the vault holds, and marks the move', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        plain.set(DEVICE, 'd1');
        plain.set(APP_KEY, 'm');
        vault.values.set(DEVICE, 'd-vault');
        const store = boot(vault, plain);
        expect(await store.settle()).toBe('moved');
        expect(vault.get(SELECTED)).toBe('c1');
        expect(vault.get(DEVICE)).toBe('d-vault');
        expect(vault.get(APP_KEY)).toBeNull();
        expect(vault.get(PLAIN_SESSION_IN_VAULT_KEY)).toBe('1');
        expect(plain.get(DEVICE)).toBe('d-vault');
        expect(store.get(DEVICE)).toBe('d-vault');
    });

    it('leaves no marker and keeps reading the plain store when the vault refuses the move', async () => {
        const vault = new FakeVault();
        vault.refuse = true;
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        const store = boot(vault, plain);
        expect(await store.settle()).toBe('refused');
        expect(vault.get(PLAIN_SESSION_IN_VAULT_KEY)).toBeNull();
        expect(store.get(SELECTED)).toBe('c1');
    });

    it('brings back what the engine wrote and keeps what it removed at the next page boot', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        plain.set(PAIRED, '["p1"]');
        await boot(vault, plain).settle();
        vault.values.set(SELECTED, 'c2');
        vault.values.delete(PAIRED);
        const next = boot(vault, plain);
        expect(await next.settle()).toBe('unchanged');
        expect(next.get(SELECTED)).toBe('c2');
        expect(next.get(PAIRED)).toBeNull();
        expect(plain.get(SELECTED)).toBe('c2');
        expect(plain.get(PAIRED)).toBeNull();
    });

    it('keeps a change an older page build made in the plain store only', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        await boot(vault, plain).settle();
        plain.set(SELECTED, 'chosen-on-old-build');
        const next = boot(vault, plain);
        expect(await next.settle()).toBe('reconciled');
        expect(vault.get(SELECTED)).toBe('chosen-on-old-build');
        expect(next.get(SELECTED)).toBe('chosen-on-old-build');
    });

    it('keeps what the engine wrote when an older build sets a plain copy and then removes it again', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        await boot(vault, plain).settle();
        vault.values.set(PAIRED, '');
        plain.set(PAIRED, '');
        plain.remove(PAIRED);
        const next = boot(vault, plain);
        expect(await next.settle()).toBe('unchanged');
        expect(next.get(PAIRED)).toBe('');
        expect(plain.get(PAIRED)).toBe('');
    });

    it('keeps a plain value the synced record does not know, such as a key a later release adds', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        await boot(vault, plain).settle();
        const record = JSON.parse(plain.get(PLAIN_SESSION_SYNCED_KEY) ?? '{}') as Record<string, unknown>;
        delete record[PAIRED];
        plain.set(PLAIN_SESSION_SYNCED_KEY, JSON.stringify(record));
        plain.set(PAIRED, '["p9"]');
        const next = boot(vault, plain);
        expect(await next.settle()).toBe('reconciled');
        expect(vault.get(PAIRED)).toBe('["p9"]');
        expect(next.get(PAIRED)).toBe('["p9"]');
    });

    it('keeps the plain values when the synced record is gone or unreadable', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        plain.set(SELECTED, 'c1');
        await boot(vault, plain).settle();
        plain.set(SELECTED, 'c-after-record-lost');
        plain.set(PLAIN_SESSION_SYNCED_KEY, 'not json');
        const next = boot(vault, plain);
        expect(await next.settle()).toBe('reconciled');
        expect(next.get(SELECTED)).toBe('c-after-record-lost');
    });

    it('writes a session key to both stores and records it as synced', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        const store = boot(vault, plain);
        await store.settle();
        store.set(SELECTED, 'c3');
        expect(store.get(SELECTED)).toBe('c3');
        await flush();
        expect(vault.get(SELECTED)).toBe('c3');
        const record = plain.get(PLAIN_SESSION_SYNCED_KEY) ?? '';
        expect(JSON.parse(record)[SELECTED]).toEqual(expect.any(String));
        expect(record).not.toContain('c3');
    });

    it('falls back to the plain store for the run when the vault refuses a write, and the next boot carries it over', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        const store = boot(vault, plain);
        await store.settle();
        vault.refuse = true;
        store.set(SELECTED, 'c4');
        await flush();
        expect(store.get(SELECTED)).toBe('c4');
        expect(vault.get(SELECTED)).toBeNull();
        vault.refuse = false;
        const next = boot(vault, plain);
        expect(await next.settle()).toBe('reconciled');
        expect(vault.get(SELECTED)).toBe('c4');
    });

    it('keeps no session value in the synced record and drops the record when told to forget', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        plain.set(SELECTED, 'cloud-secret-id');
        plain.set(PAIRED, '["paired-1"]');
        const store = boot(vault, plain);
        await store.settle();
        const record = plain.get(PLAIN_SESSION_SYNCED_KEY) ?? '';
        expect(record).not.toContain('cloud-secret-id');
        expect(record).not.toContain('paired-1');
        store.forget();
        expect(plain.get(PLAIN_SESSION_SYNCED_KEY)).toBeNull();
    });

    it('leaves keys that are not session keys to the plain store', async () => {
        const vault = new FakeVault();
        const plain = new MemoryStore();
        const store = boot(vault, plain);
        await store.settle();
        store.set(APP_KEY, 'm');
        await flush();
        expect(plain.get(APP_KEY)).toBe('m');
        expect(vault.get(APP_KEY)).toBeNull();
    });

    it('reads, after any history of page, engine and older-build writes, what was written last, and leaves it in the plain copies (an older build counts only when its plain copy differs from the last sync)', async () => {
        const key = fc.constantFrom(...SESSION_KEYS.plain);
        const value = fc.option(fc.string({ maxLength: 4 }), { nil: null });
        const step = fc.record({
            by: fc.constantFrom('page' as const, 'engine' as const, 'old-build' as const),
            key,
            value,
        });
        await fc.assert(
            fc.asyncProperty(fc.array(step, { maxLength: 25 }), async steps => {
                const vault = new FakeVault();
                const plain = new MemoryStore();
                const model = new Map<string, string | null>();
                const expected = () =>
                    new Map<string, string | null>(SESSION_KEYS.plain.map(k => [k, model.get(k) ?? null]));
                const changedByOldBuild = new Set<string>();
                let synced = expected();
                let copiesRewritten = true;
                let store = boot(vault, plain);
                const bootPage = async (): Promise<void> => {
                    changedByOldBuild.forEach(k => {
                        if (plain.get(k) !== synced.get(k)) model.set(k, plain.get(k));
                    });
                    changedByOldBuild.clear();
                    store = boot(vault, plain);
                    await store.settle();
                    synced = expected();
                    if ([...synced].some(([k, v]) => plain.get(k) !== v)) copiesRewritten = false;
                };
                await bootPage();
                for (const { by, key: k, value: v } of steps) {
                    if (by === 'page') {
                        await bootPage();
                        if (v === null) store.remove(k);
                        else store.set(k, v);
                        await flush();
                        model.set(k, v);
                        synced = expected();
                    } else if (by === 'engine') {
                        await bootPage();
                        if (v === null) vault.values.delete(k);
                        else vault.values.set(k, v);
                        model.set(k, v);
                    } else {
                        if (v === null) plain.remove(k);
                        else plain.set(k, v);
                        changedByOldBuild.add(k);
                    }
                }
                await bootPage();
                return copiesRewritten && [...model].every(([k, v]) => store.get(k) === v);
            }),
            { numRuns: 200 }
        );
    });
});
