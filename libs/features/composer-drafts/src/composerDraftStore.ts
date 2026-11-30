import { create } from 'zustand';
import type { StateCreator, StoreApi, UseBoundStore } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';

export const COMPOSER_DRAFT_MAX = 50;

export interface ComposerDraftState<F = never> {
    texts: Record<string, string>;
    held: Record<string, readonly F[]>;
    setText: (scope: string, text: string) => void;
    setHeld: (scope: string, files: readonly F[]) => void;
    clear: (scope: string) => void;
    clearAll: () => void;
}

interface PersistedComposerDrafts {
    texts: Record<string, string>;
}

export interface ComposerDraftPersistence {
    name: string;
    storage: StateStorage;
}

export interface ComposerDraftStoreOptions {
    persist?: ComposerDraftPersistence;
    max?: number;
}

export type ComposerDraftStore<F = never> = UseBoundStore<StoreApi<ComposerDraftState<F>>>;

const without = <T>(record: Record<string, T>, scope: string): Record<string, T> => {
    if (!(scope in record)) return record;
    const { [scope]: _dropped, ...rest } = record;
    return rest;
};

const storedTexts = (persisted: unknown): Record<string, string> => {
    const texts = (persisted as { texts?: unknown } | null)?.texts;
    if (!texts || typeof texts !== 'object' || Array.isArray(texts)) return {};
    return Object.fromEntries(
        Object.entries(texts).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    );
};

const draftState =
    <F>(max: number): StateCreator<ComposerDraftState<F>> =>
    (set, get) => ({
        texts: {},
        held: {},
        setText: (scope, text) => {
            const { texts } = get();
            if (text === '') {
                if (scope in texts) set({ texts: without(texts, scope) });
                return;
            }
            if (texts[scope] === text) return;
            const entries = Object.entries(without(texts, scope));
            entries.push([scope, text]);
            set({ texts: Object.fromEntries(entries.slice(-max)) });
        },
        clear: scope => {
            const { texts } = get();
            if (scope in texts) set({ texts: without(texts, scope) });
        },
        setHeld: (scope, files) => {
            const { held } = get();
            if (files.length > 0) set({ held: { ...held, [scope]: files } });
            else if (scope in held) set({ held: without(held, scope) });
        },
        clearAll: () => set({ texts: {}, held: {} }),
    });

export const createComposerDraftStore = <F = never>({
    persist: persistence,
    max = COMPOSER_DRAFT_MAX,
}: ComposerDraftStoreOptions = {}): ComposerDraftStore<F> => {
    if (!persistence) return create<ComposerDraftState<F>>()(draftState<F>(max));
    return create<ComposerDraftState<F>>()(
        persist(draftState<F>(max), {
            name: persistence.name,
            storage: createJSONStorage<PersistedComposerDrafts>(() => persistence.storage),
            partialize: state => ({ texts: state.texts }),
            merge: (persisted, current) => ({ ...current, texts: storedTexts(persisted) }),
        })
    );
};

export const hasComposerDraft = <F>(state: Pick<ComposerDraftState<F>, 'texts' | 'held'>, scope: string): boolean =>
    !!state.texts[scope]?.trim() || (state.held[scope]?.length ?? 0) > 0;
