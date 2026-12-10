import type { SessionOwnerChoice, WebHostFacts } from '@chatic/runtime-hybrid-web';
import {
    authLocation,
    checkoutNone,
    defineRuntime,
    foregroundVisibility,
    transportBrowser,
    webHostFacts,
} from '@chatic/runtime-hybrid-web';

import { cacheDesktopWebStorage, createWebConfigPorts, desktopStores, storageDesktop } from './adapters';
import { appShellHost } from './adapters/appShell';
import { engineDesktopMirror } from './adapters/engine';
import { diagnosticsHost } from './adapters/diagnostics';
import { filesBrowser } from './adapters/files';
import { linksHost } from './adapters/links';
import { mediaBrowser } from './adapters/media';
import { pushHost } from './adapters/push';
import { signInHost } from './adapters/signIn';

export const desktopWeb = defineRuntime<WebHostFacts, SessionOwnerChoice>({
    name: 'desktop-web',
    facts: webHostFacts,
    ports: {
        storage: { default: storageDesktop },
        transport: { default: transportBrowser },
        auth: { default: authLocation },
        db: { default: cacheDesktopWebStorage },
        foreground: { default: foregroundVisibility },
    },
    host: {
        checkout: { default: checkoutNone },
        media: { default: mediaBrowser },
        files: { default: filesBrowser },
        links: { default: linksHost },
        appShell: { default: appShellHost },
        signIn: { default: signInHost },
        diagnostics: { default: diagnosticsHost },
        push: { default: pushHost },
    },
    engine: { default: engineDesktopMirror() },
    constraints: [],
    data: { cache: { maxChatsPerChannel: 1000 } },
    config: createWebConfigPorts(desktopStores),
});
