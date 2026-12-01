import { createComposerDraftStore } from './composerDraftStore';
import { asDomStorage } from '@chatic/storage-compose';

import { deviceStore } from '../../storage';

export const COMPOSER_DRAFTS_STORAGE_KEY = 'chatic.composer.drafts';

export const useComposerDraftStore = createComposerDraftStore({
    persist: { name: COMPOSER_DRAFTS_STORAGE_KEY, storage: asDomStorage(deviceStore) },
});

export const clearComposerDrafts = (): void => useComposerDraftStore.getState().clearAll();
