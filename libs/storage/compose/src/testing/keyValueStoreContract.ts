import type { KeyValueStore } from '@chatic/ports';

export type KeyValueStoreContractStep =
    | { readonly set: string; readonly value: string }
    | { readonly remove: string }
    | { readonly clear: true };

export interface KeyValueStoreContractCase {
    readonly name: string;
    readonly given: readonly KeyValueStoreContractStep[];
    readonly reads: Readonly<Record<string, string | null>>;
    readonly keys: readonly string[];
}

export const KEY_VALUE_STORE_CONTRACT_CASES: readonly KeyValueStoreContractCase[] = [
    { name: 'a fresh store has no keys and reads null', given: [], reads: { a: null }, keys: [] },
    {
        name: 'a value set is read back',
        given: [{ set: 'a', value: '1' }],
        reads: { a: '1', b: null },
        keys: ['a'],
    },
    {
        name: 'setting a key again keeps the last value under one key',
        given: [
            { set: 'a', value: '1' },
            { set: 'a', value: '2' },
        ],
        reads: { a: '2' },
        keys: ['a'],
    },
    {
        name: 'remove drops that key only',
        given: [{ set: 'a', value: '1' }, { set: 'b', value: '2' }, { remove: 'a' }],
        reads: { a: null, b: '2' },
        keys: ['b'],
    },
    {
        name: 'removing a key that is not there changes nothing',
        given: [{ set: 'a', value: '1' }, { remove: 'missing' }],
        reads: { a: '1', missing: null },
        keys: ['a'],
    },
    {
        name: 'clear empties every key',
        given: [{ set: 'a', value: '1' }, { set: 'b', value: '2' }, { clear: true }],
        reads: { a: null, b: null },
        keys: [],
    },
    {
        name: 'a store keeps working after clear',
        given: [{ set: 'a', value: '1' }, { clear: true }, { set: 'b', value: '2' }],
        reads: { a: null, b: '2' },
        keys: ['b'],
    },
    {
        name: 'a value comes back exactly as it was set',
        given: [
            { set: 'json', value: '{"n":1,"s":"x"}' },
            { set: 'text', value: '한글 ✓ "quoted"\nnext line' },
        ],
        reads: { json: '{"n":1,"s":"x"}', text: '한글 ✓ "quoted"\nnext line' },
        keys: ['json', 'text'],
    },
    {
        name: 'an empty string is a value, not an absent key',
        given: [{ set: 'empty', value: '' }],
        reads: { empty: '' },
        keys: ['empty'],
    },
];

export const runKeyValueStoreContractCase = (
    store: KeyValueStore,
    contractCase: KeyValueStoreContractCase
): { expected: unknown; actual: unknown } => {
    for (const step of contractCase.given) {
        if ('set' in step) store.set(step.set, step.value);
        else if ('remove' in step) store.remove(step.remove);
        else store.clear();
    }
    const names = Object.keys(contractCase.reads);
    return {
        expected: { reads: contractCase.reads, keys: [...contractCase.keys].sort() },
        actual: {
            reads: Object.fromEntries(names.map(name => [name, store.get(name)])),
            keys: [...store.keys()].sort(),
        },
    };
};
