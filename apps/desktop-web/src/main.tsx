import { StrictMode } from 'react';

import * as ReactDOM from 'react-dom/client';

import { pageAvatarHost } from '@chatic/host-web-browser';
import { logger } from '@chatic/logger';
import { migrateLegacyPhoneCountry } from '@chatic/format/phone';
import { forgetSignedOutSession, isSessionPlainStore, startRuntime } from '@chatic/runtime-hybrid-web';
import { runtime } from '@chatic/runtime-react';

import { desktopStores } from './config/adapters';
import { desktopWeb } from './config/desktop-web';
import { pageUploadPut } from './config/upload';
import { configureAppStores } from './app/storage';
import { showSessionOwnerUnsettled } from './app/runtime/sessionOwnerUnsettled';
import { applyAppearance, useAppearancePrefsStore } from './app/shared/stores/useAppearancePrefsStore';
import { clearComposerDrafts } from './app/shared/stores/useComposerDraftStore';

import App from './app/app';

configureAppStores({ device: desktopStores.device, tab: desktopStores.tab, plain: desktopStores.plain });
runtime.avatar.configureAvatars({ ...pageAvatarHost(), put: pageUploadPut });

const started = await startRuntime(desktopWeb).catch((error: unknown) => {
    logger.error('app.runtime_start_failed', '[desktop-web] the runtime did not start; the page is not rendered', {
        error,
    });
    throw error;
});

const owner = started.owner ?? { sessionOwner: 'web' };
const rootElement = document.getElementById('root') as HTMLElement;

migrateLegacyPhoneCountry(desktopStores.webLocal);
applyAppearance(useAppearancePrefsStore.getState());

if (owner.sessionOwner === null) {
    showSessionOwnerUnsettled(rootElement);
} else {
    const plain = desktopStores.plain;
    if (owner.sessionOwner === 'native' && isSessionPlainStore(plain)) {
        runtime.session.registerSessionLogoutCallback(() => forgetSignedOutSession(plain));
    }

    runtime.session.registerSessionLogoutCallback(clearComposerDrafts);

    ReactDOM.createRoot(rootElement).render(
        <StrictMode>
            <App />
        </StrictMode>
    );
}
