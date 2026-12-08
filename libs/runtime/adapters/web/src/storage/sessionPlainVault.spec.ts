import fc from 'fast-check';

import { PLAIN_SESSION_IN_VAULT_KEY, PLAIN_SESSION_SYNCED_KEY, SESSION_KEYS } from '@chatic/session';
import { MemoryStore } from '@chatic/storage-memory';

import { sessionPlainVault, type SessionVault } from './sessionPlainVault';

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

    it('reads, after any history of page, engine and older-build writes, what was written last (an older build counts only when it changes its plain copy)', async () => {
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
                let store = boot(vault, plain);
                await store.settle();
                for (const { by, key: k, value: v } of steps) {
                    if (by === 'page') {
                        store = boot(vault, plain);
                        await store.settle();
                        if (v === null) store.remove(k);
                        else store.set(k, v);
                        await flush();
                    } else if (by === 'engine') {
                        store = boot(vault, plain);
                        await store.settle();
                        if (v === null) vault.values.delete(k);
                        else vault.values.set(k, v);
                    } else {
                        if (plain.get(k) === v) continue;
                        if (v === null) plain.remove(k);
                        else plain.set(k, v);
                    }
                    model.set(k, v);
                }
                store = boot(vault, plain);
                await store.settle();
                return [...model].every(([k, v]) => store.get(k) === v);
            }),
            { numRuns: 200 }
        );
    });
});
