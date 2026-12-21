import { app, BrowserWindow, Menu, protocol, session } from 'electron';
import { bindPermissionRequests } from '@chatic/host-desktop';

import { applyDevChannelIdentity, DESKTOP_WEB_URL, IS_DEV_CHANNEL } from './appChannel';
import { bringToFront } from './bringToFront';
import { bootCustomUi } from './customUiIpc';
import { CUSTOM_UI_SCHEME_PRIVILEGES } from './customUiProtocol';
import { bindDeeplinkEvents, openColdDeeplink, registerProtocolClient } from './deeplinks';
import { createDeviceVault } from './deviceVault';
import {
    createDesktopEngineSession,
    engineClaudeTrayItems,
    engineSessionEnabled,
    pageVault,
    registerEngineAgent,
    registerEngineOffer,
} from './engine/desktopEngine';
import { bindDownloads } from './downloadsIpc';
import { createWindow, type MainWindowDeps } from './mainWindow';
import { buildAppMenu, setEngineTrayItems } from './menus';
import { registerMacNotifications } from './osNotifications';
import { shellState } from './shellState';
import { DesktopSubWebViewService } from './subWebView/DesktopSubWebViewService';
import { initWebUrl, isTrustedUrl } from './webUrl';

applyDevChannelIdentity();

initWebUrl(DESKTOP_WEB_URL);

protocol.registerSchemesAsPrivileged([CUSTOM_UI_SCHEME_PRIVILEGES]);

const subWebViewService = new DesktopSubWebViewService(error => console.error('[sub-webview] listener threw', error));

const secureStorage = createDeviceVault();

let mainWindow: BrowserWindow | null = null;

const engine = engineSessionEnabled(
    import.meta.env.MAIN_VITE_ENGINE_SESSION,
    process.platform,
    IS_DEV_CHANNEL,
    import.meta.env.MAIN_VITE_WINDOWS_ENGINE
)
    ? createDesktopEngineSession({
          vault: secureStorage,
          reloadPage: () => mainWindow?.webContents.reload(),
      })
    : undefined;

const windowDeps: MainWindowDeps = {
    secureStorage: pageVault(secureStorage),
    subWebViewService,
    ...(engine ? { engine } : {}),
};

let engineStopped = false;

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
    app.quit();
} else {
    registerProtocolClient();

    bindDeeplinkEvents();

    app.on('before-quit', event => {
        shellState.isQuitting = true;
        if (!engine || engineStopped) return;
        if (shellState.installingUpdate) return;
        event.preventDefault();
        void engine.stop().finally(() => {
            engineStopped = true;
            app.quit();
        });
    });

    app.whenReady().then(() => {
        bindPermissionRequests(session.defaultSession, isTrustedUrl);
        bindDownloads();
        bootCustomUi();

        void secureStorage.start();
        registerEngineOffer(engine);
        registerEngineAgent(engine);

        Menu.setApplicationMenu(buildAppMenu());
        if (engine) setEngineTrayItems(engineClaudeTrayItems());
        mainWindow = createWindow(windowDeps);

        registerMacNotifications();

        openColdDeeplink();

        app.on('activate', () => {
            const [existing] = BrowserWindow.getAllWindows();
            if (!existing) {
                mainWindow = createWindow(windowDeps);
                return;
            }
            bringToFront(existing);
        });
    });
}
