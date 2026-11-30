import { describe, expect, it } from 'vitest';
import type { StateStorage } from 'zustand/middleware';

import { COMPOSER_DRAFT_MAX, createComposerDraftStore, hasComposerDraft } from './composerDraftStore';

interface Held {
    id: string;
}

const memoryBacking = () => {
    const values = new Map<string, string>();
    const writes = { count: 0 };
    const storage: StateStorage = {
        getItem: name => values.get(name) ?? null,
        setItem: (name, value) => {
            writes.count += 1;
            values.set(name, value);
        },
        removeItem: name => void values.delete(name),
    };
    return { values, writes, storage };
};

describe('createComposerDraftStore', () => {
    describe('the draft rules every app shares', () => {
        it('drops a draft emptied in the field and leaves the state alone when nothing changes', () => {
            const store = createComposerDraftStore();
            store.getState().setText('room', 'hello');
            store.getState().setText('room', '');
            expect(store.getState().texts).toEqual({});

            const before = store.getState();
            store.getState().setText('other', '');
            store.getState().clear('missing');
            store.getState().setText('missing', '');
            expect(store.getState()).toBe(before);
        });

        it('rewrites nothing when the same text arrives again', () => {
            const store = createComposerDraftStore();
            store.getState().setText('room', 'same');
            const before = store.getState();

            store.getState().setText('room', 'same');

            expect(store.getState()).toBe(before);
        });

        it('clears one scope and keeps the others', () => {
            const store = createComposerDraftStore();
            store.getState().setText('room', 'a');
            store.getState().setText('room#7', 'b');

            store.getState().clear('room');

            expect(store.getState().texts).toEqual({ 'room#7': 'b' });
        });

        it('keeps the newest drafts up to the cap, a write moving its scope to the newest end', () => {
            const store = createComposerDraftStore();
            for (let i = 0; i < COMPOSER_DRAFT_MAX; i += 1) store.getState().setText(`s${i}`, 'x');
            store.getState().setText('s0', 'again');

            store.getState().setText('fresh', 'y');

            const texts = store.getState().texts;
            expect(Object.keys(texts)).toHaveLength(COMPOSER_DRAFT_MAX);
            expect(texts.s0).toBe('again');
            expect(texts.s1).toBeUndefined();
            expect(texts.fresh).toBe('y');
        });

        it('takes its cap from max', () => {
            const store = createComposerDraftStore({ max: 2 });

            store.getState().setText('a', '1');
            store.getState().setText('b', '2');
            store.getState().setText('c', '3');

            expect(store.getState().texts).toEqual({ b: '2', c: '3' });
        });

        it('holds files per scope and forgets a scope whose files are gone', () => {
            const store = createComposerDraftStore<Held>();

            store.getState().setHeld('room', [{ id: 'f1' }]);
            expect(store.getState().held).toEqual({ room: [{ id: 'f1' }] });

            store.getState().setHeld('room', []);
            expect(store.getState().held).toEqual({});
        });

        it('lets every draft go at once, the held files included', () => {
            const store = createComposerDraftStore<Held>();
            store.getState().setText('room', 'hello');
            store.getState().setHeld('room', [{ id: 'f1' }]);

            store.getState().clearAll();

            expect(store.getState().texts).toEqual({});
            expect(store.getState().held).toEqual({});
        });
    });

    describe('persistence is the app’s choice', () => {
        it('keeps the drafts in memory only when the app passes no storage', () => {
            const store = createComposerDraftStore();
            store.getState().setText('room', 'hello');

            expect('persist' in store).toBe(false);
        });

        it('writes the texts, and never the held files, to the storage the app passes', () => {
            const { values, storage } = memoryBacking();
            const store = createComposerDraftStore<Held>({ persist: { name: 'drafts', storage } });

            store.getState().setText('room', 'hello');
            store.getState().setHeld('room', [{ id: 'f1' }]);

            expect(JSON.parse(values.get('drafts') ?? '{}').state).toEqual({ texts: { room: 'hello' } });
        });

        it('brings the stored texts back in a store made over the same storage', () => {
            const { storage } = memoryBacking();
            createComposerDraftStore({ persist: { name: 'drafts', storage } })
                .getState()
                .setText('room', 'half a thought');

            const reopened = createComposerDraftStore({ persist: { name: 'drafts', storage } });

            expect(reopened.getState().texts).toEqual({ room: 'half a thought' });
        });

        it('reads back only string drafts from a stored value it did not write', () => {
            const { values, storage } = memoryBacking();
            values.set('drafts', JSON.stringify({ state: { texts: { room: 'kept', bad: 7 } }, version: 0 }));
            expect(createComposerDraftStore({ persist: { name: 'drafts', storage } }).getState().texts).toEqual({
                room: 'kept',
            });

            values.set('drafts', JSON.stringify({ state: { texts: null }, version: 0 }));
            expect(createComposerDraftStore({ persist: { name: 'drafts', storage } }).getState().texts).toEqual({});
        });

        it('writes nothing for a change that changes nothing', () => {
            const { writes, storage } = memoryBacking();
            const store = createComposerDraftStore({ persist: { name: 'drafts', storage } });
            store.getState().setText('room', 'hello');
            const before = writes.count;

            store.getState().setText('room', 'hello');
            store.getState().setText('empty', '');
            store.getState().clear('missing');

            expect(writes.count).toBe(before);
        });
    });
});

describe('hasComposerDraft', () => {
    it('counts text that is not blank, or a held file', () => {
        const state = {
            texts: { typed: 'hi', blank: '   ' },
            held: { file: [{ id: 'f1' }] as readonly Held[] },
        };

        expect(hasComposerDraft(state, 'typed')).toBe(true);
        expect(hasComposerDraft(state, 'file')).toBe(true);
        expect(hasComposerDraft(state, 'blank')).toBe(false);
        expect(hasComposerDraft(state, 'none')).toBe(false);
    });
});
