import { beforeEach, describe, expect, it } from 'vitest';

import { COMPOSER_DRAFTS_STORAGE_KEY, clearComposerDrafts, useComposerDraftStore } from './useComposerDraftStore';

const stored = () => JSON.parse(localStorage.getItem(COMPOSER_DRAFTS_STORAGE_KEY) ?? '{}').state;

beforeEach(() => {
    useComposerDraftStore.setState({ texts: {}, held: {} });
    localStorage.clear();
});

describe('useComposerDraftStore — the desktop policy', () => {
    it('keeps a channel draft on the device, so a relaunch finds it', () => {
        useComposerDraftStore.getState().setText('ch-1', 'half a thought');
        useComposerDraftStore.getState().setText('ch-1::thread::7', 'a reply');

        expect(stored()).toEqual({ texts: { 'ch-1': 'half a thought', 'ch-1::thread::7': 'a reply' } });
    });

    it('removes a draft from the device once the field is emptied', () => {
        useComposerDraftStore.getState().setText('ch-1', 'gone soon');

        useComposerDraftStore.getState().clear('ch-1');

        expect(stored()).toEqual({ texts: {} });
    });

    it('empties every draft at once for a sign-out', () => {
        useComposerDraftStore.getState().setText('ch-1', 'one');
        useComposerDraftStore.getState().setText('ch-2', 'two');

        clearComposerDrafts();

        expect(useComposerDraftStore.getState().texts).toEqual({});
        expect(stored()).toEqual({ texts: {} });
    });
});
