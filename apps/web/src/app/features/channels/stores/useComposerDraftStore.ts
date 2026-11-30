import { createComposerDraftStore } from '@chatic/composer-drafts';
import type { ChatAttachmentSource } from '@chatic/runtime-react';
import { asDomStorage } from '@chatic/storage';

import { deviceStore } from '../../../storage';

export interface HeldFileDraft {
    id: string;
    source: ChatAttachmentSource;
}

export const useComposerDraftStore = createComposerDraftStore<HeldFileDraft>({
    persist: { name: 'chatic.composer.drafts', storage: asDomStorage(deviceStore) },
});

export const clearComposerDrafts = (): void => useComposerDraftStore.getState().clearAll();
