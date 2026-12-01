import { createComposerDraftStore } from './composerDraftStore';
import type { ChatAttachmentSource } from '@chatic/runtime-react';
import { asDomStorage } from '@chatic/storage-compose';

import { deviceStore } from '../../../storage';

export interface HeldFileDraft {
    id: string;
    source: ChatAttachmentSource;
}

export const useComposerDraftStore = createComposerDraftStore<HeldFileDraft>({
    persist: { name: 'chatic.composer.drafts', storage: asDomStorage(deviceStore) },
});

export const clearComposerDrafts = (): void => useComposerDraftStore.getState().clearAll();
