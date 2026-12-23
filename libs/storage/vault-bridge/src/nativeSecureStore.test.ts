import { KEY_VALUE_STORE_CONTRACT_CASES, runKeyValueStoreContractCase } from '@chatic/storage-compose/testing';
import { MemoryStore } from '@chatic/storage-memory';

import { isNativeStore } from './isNativeStore.util';
import { NativeSecureStore } from './nativeSecureStore';

import type { NativeReadResult, NativeStorageChannel } from './types';

const fakeShell = (read: NativeReadResult | Promise<NativeReadResult> = { status: 'available', values: {} }) => {
    const saves: { set: Record<string, string>; remove: string[] }[] = [];
    const vault: Record<string, string> = {};
    let clears = 0;
    const answers = { save: true, clear: true };
    const channel: NativeStorageChannel = {
        read: () => Promise.resolve(read),
        save: async (set, remove) => {
            saves.push({ set, remove });
            if (!answers.save) return false;
            Object.assign(vault, set);
            remove.forEach(key => delete vault[key]);
            return true;
        },
        clear: async () => {
            clears += 1;
            if (answers.clear) Object.keys(vault).forEach(key => delete vault[key]);
            return answers.clear;
        },
    };
    return { channel, saves, vault, answers, clears: () => clears };
};

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

describe('NativeSecureStore', () => {
    it('answers from memory once hydrated', async () => {
        const shell = fakeShell({ status: 'available', values: { token: 't1' } });
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });

        const result = await store.hydrate();

        expect(result.status).toBe('available');
        expect(store.status).toBe('available');
        expect(store.get('token')).toBe('t1');
        expect(store.keys()).toEqual(['token']);
    });

    it('sends the writes of one turn as one save, with the last value of each key', async () => {
        const shell = fakeShell();
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();

        store.set('a', '1');
        store.set('a', '2');
        store.set('b', '3');
        store.remove('b');
        await settle();

        expect(shell.saves).toEqual([{ set: { a: '2' }, remove: ['b'] }]);
        expect(shell.vault).toEqual({ a: '2' });
    });

    it('resolves flush only once the shell confirmed the writes', async () => {
        const shell = fakeShell();
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();

        store.set('token', 't');
        await store.flush();

        expect(shell.vault).toEqual({ token: 't' });
    });

    it('clears the vault on clear, and rejects flush when the shell refuses', async () => {
        const shell = fakeShell({ status: 'available', values: { token: 't' } });
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();

        store.clear();
        await store.flush();
        expect(shell.clears()).toBe(1);
        expect(store.keys()).toEqual([]);

        shell.answers.clear = false;
        store.set('token', 'again');
        store.clear();
        await expect(store.flush()).rejects.toThrow();
    });

    it('falls back for the run when the vault is unavailable, and never reports that as empty data', async () => {
        const fallback = new MemoryStore();
        const shell = fakeShell({ status: 'unavailable', reason: 'locked', values: {} });
        const store = new NativeSecureStore({ channel: shell.channel, fallback });

        const result = await store.hydrate();
        store.set('token', 't');

        expect(result).toEqual({ status: 'unavailable', reason: 'locked', values: {} });
        expect(store.status).toBe('unavailable');
        expect(fallback.get('token')).toBe('t');
        expect(store.get('token')).toBe('t');
        expect(shell.saves).toEqual([]);
        await expect(store.flush()).rejects.toThrow();
    });

    it('reads a shell that never answers as unavailable, not as empty', async () => {
        const channel: NativeStorageChannel = {
            read: () => new Promise(() => undefined),
            save: async () => true,
            clear: async () => true,
        };
        const store = new NativeSecureStore({ channel, fallback: new MemoryStore(), timeoutMs: 10 });

        await expect(store.hydrate()).resolves.toEqual({ status: 'unavailable', reason: 'error', values: {} });
        expect(store.status).toBe('unavailable');
    });

    it('moves what it holds to the fallback when a save is refused, so the run stays signed in', async () => {
        const fallback = new MemoryStore();
        const shell = fakeShell({ status: 'available', values: { relay: 'r' } });
        const store = new NativeSecureStore({ channel: shell.channel, fallback });
        await store.hydrate();

        shell.answers.save = false;
        store.set('cloud', 'c');
        await expect(store.flush()).rejects.toThrow();

        expect(store.status).toBe('unavailable');
        expect(fallback.get('relay')).toBe('r');
        expect(fallback.get('cloud')).toBe('c');
        expect(store.get('cloud')).toBe('c');
    });

    it('clears only its own keys from the fallback', async () => {
        const fallback = new MemoryStore();
        fallback.set('someone-else', 'x');
        const shell = fakeShell({ status: 'unavailable', reason: 'error', values: {} });
        const store = new NativeSecureStore({ channel: shell.channel, fallback });
        await store.hydrate();
        store.set('token', 't');

        store.clear();

        expect(fallback.keys()).toEqual(['someone-else']);
        expect(store.keys()).toEqual([]);
    });
});

describe('NativeSecureStore.offer', () => {
    const hydrated = async (values: Record<string, string> = {}) => {
        const shell = fakeShell({ status: 'available', values });
        Object.assign(shell.vault, values);
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();
        return { shell, store };
    };

    it('writes a key the store does not hold, and answers once the shell confirmed it', async () => {
        const { shell, store } = await hydrated({ token: 't' });

        await expect(store.offer('id', 'v')).resolves.toBe(true);

        expect(shell.vault).toEqual({ token: 't', id: 'v' });
        expect(store.get('id')).toBe('v');
    });

    it('leaves the store on the vault, with what it holds, when the shell refuses', async () => {
        const { shell, store } = await hydrated({ token: 't' });
        shell.answers.save = false;

        await expect(store.offer('id', 'v')).resolves.toBe(false);

        expect(store.status).toBe('available');
        expect(store.get('token')).toBe('t');
        expect(store.get('id')).toBeNull();
    });

    it('never overwrites a key the store holds', async () => {
        const { shell, store } = await hydrated({ id: 'held' });

        await expect(store.offer('id', 'other')).resolves.toBe(false);

        expect(shell.saves).toEqual([]);
        expect(store.get('id')).toBe('held');
    });

    it('writes nothing while the store is unavailable, not even to its fallback', async () => {
        const shell = fakeShell({ status: 'unavailable', reason: 'locked', values: {} });
        const fallback = new MemoryStore();
        const store = new NativeSecureStore({ channel: shell.channel, fallback });
        await store.hydrate();

        await expect(store.offer('id', 'v')).resolves.toBe(false);

        expect(shell.saves).toEqual([]);
        expect(fallback.get('id')).toBeNull();
    });

    it('lets a write made while it was in flight win, in memory and in the vault', async () => {
        const { shell, store } = await hydrated();

        const offered = store.offer('id', 'offered');
        store.remove('id');
        await offered;
        await store.flush();

        expect(store.get('id')).toBeNull();
        expect(shell.vault.id).toBeUndefined();
    });

    it('waits behind a send already queued, so the vault sees writes in order', async () => {
        const { shell, store } = await hydrated();

        store.set('id', 'set-first');
        await expect(store.offer('id', 'offered')).resolves.toBe(false);
        await settle();

        expect(shell.vault.id).toBe('set-first');
    });
});

describe('NativeSecureStore.tryWrite', () => {
    it('writes the keys and answers from memory once the shell confirms', async () => {
        const shell = fakeShell();
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();

        expect(await store.tryWrite({ a: '1', b: '2' }, [])).toBe(true);
        expect(await store.tryWrite({}, ['b'])).toBe(true);

        expect(shell.vault).toEqual({ a: '1' });
        expect(store.get('a')).toBe('1');
        expect(store.get('b')).toBeNull();
    });

    it('keeps the store on the vault when the shell refuses, so the tokens written later still reach it', async () => {
        const shell = fakeShell({ status: 'available', values: { token: 't1' } });
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();

        shell.answers.save = false;
        expect(await store.tryWrite({ big: 'x' }, [])).toBe(false);
        expect(store.status).toBe('available');
        expect(store.get('big')).toBeNull();

        shell.answers.save = true;
        store.set('token', 't2');
        await settle();
        expect(shell.vault.token).toBe('t2');
    });
});

describe('NativeSecureStore.tryWrite refusals', () => {
    it('writes nothing while the vault is unavailable', async () => {
        const shell = fakeShell({ status: 'unavailable', reason: 'locked', values: {} });
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();
        expect(await store.tryWrite({ a: '1' }, [])).toBe(false);
        expect(shell.saves).toEqual([]);
    });

    it('writes nothing once a clear is pending, so nothing lands after a logout', async () => {
        const shell = fakeShell({ status: 'available', values: { a: '0' } });
        const store = new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() });
        await store.hydrate();
        store.clear();
        expect(await store.tryWrite({ a: '1' }, [])).toBe(false);
        await settle();
        expect(shell.vault).toEqual({});
    });
});

describe('isNativeStore', () => {
    it('tells a store the shell keeps from a plain one', () => {
        const shell = fakeShell();
        expect(isNativeStore(new NativeSecureStore({ channel: shell.channel, fallback: new MemoryStore() }))).toBe(
            true
        );
        expect(isNativeStore(new MemoryStore())).toBe(false);
    });
});

describe('NativeSecureStore — key-value store contract', () => {
    it.each(KEY_VALUE_STORE_CONTRACT_CASES)('$name', async contractCase => {
        const store = new NativeSecureStore({ channel: fakeShell().channel, fallback: new MemoryStore() });
        await store.hydrate();
        const { expected, actual } = runKeyValueStoreContractCase(store, contractCase);
        expect(actual).toEqual(expected);
    });

    it.each(KEY_VALUE_STORE_CONTRACT_CASES)(
        '$name, on the memory fallback when the vault is unavailable',
        async contractCase => {
            const store = new NativeSecureStore({
                channel: fakeShell({ status: 'unavailable', reason: 'error', values: {} }).channel,
                fallback: new MemoryStore(),
            });
            await store.hydrate();
            const { expected, actual } = runKeyValueStoreContractCase(store, contractCase);
            expect(actual).toEqual(expected);
        }
    );
});
