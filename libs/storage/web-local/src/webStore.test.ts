import { KEY_VALUE_STORE_CONTRACT_CASES, runKeyValueStoreContractCase } from '@chatic/storage-compose/testing';
import { WebStore, webLocalStore } from './webStore';

describe('WebStore', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('writes through to the web storage it wraps', () => {
        const store = WebStore.local();
        store.set('k', 'v');
        expect(localStorage.getItem('k')).toBe('v');
        store.remove('k');
        expect(localStorage.getItem('k')).toBeNull();
    });

    it('answers with what the storage holds now, including writes made around it', () => {
        const store = WebStore.session();
        sessionStorage.setItem('k', 'outside');
        expect(store.get('k')).toBe('outside');
        expect(store.keys()).toEqual(['k']);
    });

    it('keeps local and session storage apart', () => {
        WebStore.session().set('k', 'session');
        expect(localStorage.getItem('k')).toBeNull();
        expect(WebStore.local().get('k')).toBeNull();
    });

    it('falls back to memory when there is no web storage', () => {
        const store = WebStore.over(undefined);
        store.set('k', 'v');
        expect(store.get('k')).toBe('v');
        expect(localStorage.getItem('k')).toBeNull();
    });
});

describe('webLocalStore', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it("reads and writes this origin's localStorage, and never sessionStorage", () => {
        webLocalStore().set('k', 'v');
        expect(localStorage.getItem('k')).toBe('v');
        expect(sessionStorage.getItem('k')).toBeNull();
    });
});

describe('WebStore.local — key-value store contract', () => {
    beforeEach(() => localStorage.clear());

    it.each(KEY_VALUE_STORE_CONTRACT_CASES)('$name', contractCase => {
        const { expected, actual } = runKeyValueStoreContractCase(WebStore.local(), contractCase);
        expect(actual).toEqual(expected);
    });
});
