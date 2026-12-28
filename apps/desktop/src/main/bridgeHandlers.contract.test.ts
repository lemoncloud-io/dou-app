import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { WEB_MESSAGE_RESPONSE_TYPE, type WebMessagePayloadMap, type WebMessageType } from '@chatic/bridge-messages';
import { AppBridgeHost, JsonProtocol, type RequestMessage, type ResponseMessage } from '@chatic/bridge-host';
import { InMemoryAdapter, WebBridgeClient } from '@chatic/bridge-client';

import { DESKTOP_MAIN_HOST_OPTIONS, registerHandlers, type DesktopBridgeDeps } from './bridgeHandlers';
import { startUpdater } from './updater';

jest.mock('electron', () => ({
    app: { isPackaged: true, on: jest.fn(), getPath: () => mockLogs, getVersion: () => '1.0.0' },
    powerMonitor: { on: jest.fn() },
}));

jest.mock('electron-updater', () => ({
    __esModule: true,
    default: {
        autoUpdater: {
            on: jest.fn(),
            checkForUpdates: jest.fn(() => Promise.resolve()),
            downloadUpdate: jest.fn(() => Promise.resolve()),
            quitAndInstall: jest.fn(),
        },
    },
}));
jest.mock('./unfurl', () => ({
    fetchUrlMetadata: jest.fn(async (url: string) => ({ success: true, url, title: 'Example' })),
}));

const mockLogs = mkdtempSync(join(tmpdir(), 'updater-'));
afterAll(() => rmSync(mockLogs, { recursive: true, force: true }));

const PHONE = 'Phone OS or hardware surface with no desktop counterpart';
const BROWSER = 'desktop-web does it with the browser (file input, downloads, clipboard, links)';
const NO_STORE = 'No cache, preference or config store in the main process; desktop-web keeps them in the renderer';
const PHONE_PUSH = "Phone push bookkeeping; desktop push arrives through the main process's FCM receiver";
const PHONE_LOGS = "The phone shell's log relay and report queue; desktop-web never sends them";
const PHONE_TOOLING = "The phone shell's boot, resume, perf and debug-panel tooling";
const STORE_IAP = 'Store purchases happen on the phones only';
const SYSTEM_BROWSER_LOGIN = 'Desktop social login runs in the system browser and returns by deeplink';
const STORE_UPDATE = 'Store update check; desktop updates itself (StartUpdateDownload / RestartToUpdate)';
const WEB_OWNS_SESSION =
    'No engine session is injected (MAIN_VITE_ENGINE_SESSION off): desktop-web runs its own runtime and is offered none';
const SUB_WEBVIEW_PAGE = "A sub WebView page's request; the main window's host never answers it";

const DESKTOP_UNSUPPORTED = {
    SetCanGoBack: PHONE,
    OpenSettings: PHONE,
    StartFileTransfer: BROWSER,
    CancelFileTransfer: BROWSER,
    ListFileTransfers: BROWSER,
    AckFileTransfers: BROWSER,
    WriteTempFile: BROWSER,
    CreateDummyFile: PHONE_TOOLING,
    OpenShareSheet: PHONE,
    GetContacts: PHONE,
    OpenDocument: BROWSER,
    OpenCamera: PHONE,
    OpenPhotoLibrary: BROWSER,
    ListPhotoAlbums: BROWSER,
    ListPhotos: BROWSER,
    ReadPhoto: BROWSER,
    KeepLibraryVideo: BROWSER,
    ManagePhotoSelection: BROWSER,
    SaveToPhotoLibrary: PHONE,
    ShareFile: PHONE,
    OpenFile: BROWSER,
    SaveFile: BROWSER,
    PickAttachments: BROWSER,
    PrepareVideo: BROWSER,
    ReadAttachment: BROWSER,
    ReadVideoFrame: BROWSER,
    StartAudioRecording: PHONE,
    StopAudioRecording: PHONE,
    FetchShareIntake: PHONE,
    ReleaseShareIntake: PHONE,
    SaveShareDestinations: PHONE,
    RequestPermission: PHONE,
    GetPermissionStatus: PHONE,
    OpenURL: BROWSER,
    SendSms: PHONE,
    FetchAppIcon: PHONE,
    FetchAppIconList: PHONE,
    ChangeAppIcon: PHONE,
    CopyToClipboard: BROWSER,
    TriggerHaptic: PHONE,
    DismissResumeOverlay: PHONE_TOOLING,
    FirstScreenReady: PHONE_TOOLING,
    FetchBadgeCount: PHONE_PUSH,
    FetchBadgeBase: PHONE_PUSH,
    FetchPushMarks: PHONE_PUSH,
    ClearRoomNotifications: PHONE_PUSH,
    FetchProducts: STORE_IAP,
    FetchCurrentPurchases: STORE_IAP,
    Purchase: STORE_IAP,
    FinishPurchaseTransaction: STORE_IAP,
    OpenSubscriptionManagement: STORE_IAP,
    FetchCacheData: NO_STORE,
    FetchManyCacheData: NO_STORE,
    FetchLastChatsData: NO_STORE,
    FetchAllCacheData: NO_STORE,
    SaveCacheData: NO_STORE,
    SaveAllCacheData: NO_STORE,
    DeleteCacheData: NO_STORE,
    DeleteAllCacheData: NO_STORE,
    ClearCacheData: NO_STORE,
    ClearCacheDataByChannel: NO_STORE,
    SearchGlobalCacheData: NO_STORE,
    FetchChatMediaCacheData: NO_STORE,
    CountChatMediaCacheData: NO_STORE,
    SaveChatMediaCacheData: NO_STORE,
    FetchPreference: NO_STORE,
    DeletePreference: NO_STORE,
    OAuthLogin: SYSTEM_BROWSER_LOGIN,
    OAuthLogout: SYSTEM_BROWSER_LOGIN,
    SaveConfigValue: NO_STORE,
    ClearConfigValue: NO_STORE,
    DeleteFcmToken: PHONE_TOOLING,
    FetchBootRecords: PHONE_TOOLING,
    ClearBootRecords: PHONE_TOOLING,
    FetchNativeStorageSummary: PHONE_TOOLING,
    ClearNativeCache: PHONE_TOOLING,
    ApplyCustomZip: PHONE_TOOLING,
    DisableCustomZip: PHONE_TOOLING,
    FetchCustomZipStatus: PHONE_TOOLING,
    SendLog: PHONE_LOGS,
    FetchLogUploadQueue: PHONE_LOGS,
    AckLogUploadQueue: PHONE_LOGS,
    ClearLogUploadQueue: PHONE_LOGS,
    FetchPendingReports: PHONE_LOGS,
    AckPendingReports: PHONE_LOGS,
    SendBootMetrics: PHONE_TOOLING,
    SetDebugMode: PHONE_TOOLING,
    StartPerfTrace: PHONE_TOOLING,
    StopPerfTrace: PHONE_TOOLING,
    FetchTestRecord: NO_STORE,
    FetchAllTestRecords: NO_STORE,
    SaveTestRecord: NO_STORE,
    SaveAllTestRecords: NO_STORE,
    ClearTestRecords: NO_STORE,
    CheckAppUpdate: STORE_UPDATE,
    OpenStore: STORE_UPDATE,
    FinishSubWebView: SUB_WEBVIEW_PAGE,
    SetSubWebViewTitle: SUB_WEBVIEW_PAGE,
    GetSubWebViewUserKey: SUB_WEBVIEW_PAGE,
    SetSubWebViewCloseGuard: SUB_WEBVIEW_PAGE,
    ReportSubWebViewError: SUB_WEBVIEW_PAGE,
    GetSubWebViewStorage: SUB_WEBVIEW_PAGE,
    SetSubWebViewStorage: SUB_WEBVIEW_PAGE,
    RemoveSubWebViewStorage: SUB_WEBVIEW_PAGE,
    ClearSubWebViewStorage: SUB_WEBVIEW_PAGE,
    GetSubWebViewStorageInfo: SUB_WEBVIEW_PAGE,
    GetSubWebViewPermission: SUB_WEBVIEW_PAGE,
    RequestSubWebViewPermission: SUB_WEBVIEW_PAGE,
    RuntimeHello: WEB_OWNS_SESSION,
    RuntimeCall: WEB_OWNS_SESSION,
    RuntimeSubscribe: WEB_OWNS_SESSION,
    RuntimeUnsubscribe: WEB_OWNS_SESSION,
    FetchSessionOwner: WEB_OWNS_SESSION,
    SetSessionOwner: WEB_OWNS_SESSION,
    SetDefaultSessionOwner: WEB_OWNS_SESSION,
} satisfies Partial<Record<WebMessageType, string>>;

const SAMPLE_REQUESTS: Partial<{ [K in WebMessageType]: WebMessagePayloadMap[K] }> = {
    WebAppReady: {},
    Ping: { payload: 'probe' },
    AckAppEvent: { ackId: 'probe' },
    SavePreference: { key: 'theme', value: 'dark' },
    ShowNotification: { title: 'Alex', body: 'hello', deeplink: 'chatic://room/1' },
    FetchUrlMetadata: { url: 'https://example.com' },
    FetchFcmToken: {},
    SetBadgeCount: { count: 3 },
    StartUpdateDownload: {},
    RestartToUpdate: {},
    StorageGet: { medium: 'nativeSecure' },
    StorageSave: { medium: 'nativeSecure', set: { token: 'abc' }, remove: ['old'] },
    StorageClear: { medium: 'nativeSecure' },
    OpenSubWebView: { url: 'https://quiz.apps.chatic.io/' },
    CloseSubWebView: { viewId: 'view-1' },
};

const VOCABULARY = Object.keys(WEB_MESSAGE_RESPONSE_TYPE) as WebMessageType[];
const UNSUPPORTED = Object.keys(DESKTOP_UNSUPPORTED);

const createDeps = (): jest.Mocked<DesktopBridgeDeps> => ({
    showNotification: jest.fn(),
    awaitFcmToken: jest.fn(() => Promise.resolve('fcm-token')),
    setBadgeCount: jest.fn<boolean, [number, string?]>(() => true),
    secureStorage: {
        get: jest.fn(() => Promise.resolve({ status: 'available' as const, values: { token: 'abc' } })),
        save: jest.fn(() => Promise.resolve(true)),
        clear: jest.fn(() => Promise.resolve(true)),
    },
    subWebView: {
        open: jest.fn(() => ({
            ok: true as const,
            view: {
                viewId: 'view-1',
                url: 'https://quiz.apps.chatic.io/',
                origin: 'https://quiz.apps.chatic.io',
                trust: 'reviewed' as const,
                params: {},
            },
        })),
        close: jest.fn(() => ({ ok: true as const })),
    },
});

const createShell = (deps = createDeps(), deliver?: (raw: string) => void) => {
    const replies: ResponseMessage[] = [];
    const host = new AppBridgeHost({
        sendToWeb: raw => {
            replies.push(JsonProtocol.decode(raw) as ResponseMessage);
            deliver?.(raw);
        },
        ...DESKTOP_MAIN_HOST_OPTIONS,
    });
    registerHandlers(host, deps);
    const interval = jest.spyOn(global, 'setInterval').mockReturnValue(0 as any);
    startUpdater(host, jest.fn());
    interval.mockRestore();

    const send = async (type: WebMessageType, data: unknown): Promise<ResponseMessage | undefined> => {
        const refId = `ref-${type}`;
        const request = { type, data, refId, version: '1' } as RequestMessage;
        await host.handleMessage(JsonProtocol.encode(request) as string);
        return replies.find(reply => reply.refId === refId);
    };
    return { host, deps, send };
};

describe('desktop bridge contract', () => {
    const registeredTypes = (): string[] => {
        const register = jest.spyOn(AppBridgeHost.prototype, 'registerHandler');
        createShell();
        const types = register.mock.calls.map(call => call[0] as string);
        register.mockRestore();
        return types;
    };

    it('answers every request in the vocabulary, or lists it as unsupported', () => {
        const registered = new Set(registeredTypes());

        const undecided = VOCABULARY.filter(type => !registered.has(type) && !UNSUPPORTED.includes(type));

        expect(undecided).toEqual([]);
    });

    it('registers no handler for a request outside the vocabulary', () => {
        const stale = registeredTypes().filter(type => !(type in WEB_MESSAGE_RESPONSE_TYPE));

        expect(stale).toEqual([]);
    });

    it('lists as unsupported only requests in the vocabulary', () => {
        const stale = UNSUPPORTED.filter(type => !(type in WEB_MESSAGE_RESPONSE_TYPE));

        expect(stale).toEqual([]);
    });

    it('lists as unsupported only requests that have no handler', () => {
        const registered = new Set(registeredTypes());

        const handled = UNSUPPORTED.filter(type => registered.has(type));

        expect(handled).toEqual([]);
    });

    it('registers handlers only in the files this suite loads', () => {
        const allowed = ['bridgeHandlers.ts', 'subWebView/desktopSubBridgeHost.ts', '@chatic/host-desktop/updater.ts'];
        const sources = (dir: string): string[] =>
            readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
                entry.isDirectory() ? sources(join(dir, entry.name)) : [join(dir, entry.name)]
            );

        const registering = (dir: string, name: (file: string) => string): string[] =>
            sources(dir)
                .filter(file => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
                .filter(file => readFileSync(file, 'utf8').includes('.registerHandler('))
                .map(name);
        const hostDesktop = join(__dirname, '../../../../libs/host/desktop/src');

        const elsewhere = [
            ...registering(join(__dirname, '..'), file => relative(__dirname, file)),
            ...registering(hostDesktop, file => `@chatic/host-desktop/${relative(hostDesktop, file)}`),
        ].filter(file => !allowed.includes(file));

        expect(elsewhere).toEqual([]);
    });

    it('advertises in the handshake exactly the requests it answers', async () => {
        const adapter = new InMemoryAdapter();
        const { host } = createShell(createDeps(), raw => adapter.receiveFromApp(JsonProtocol.decode(raw) as any));
        adapter.setAppHost(host);
        (globalThis as { window?: unknown }).window = globalThis;
        let report;
        try {
            const client = new WebBridgeClient({ adapter, isBridgeAvailable: () => true, timeoutMs: 1000 });
            try {
                report = (await client.request({ type: 'WebAppReady', data: {} })).data;
            } finally {
                client.destroy();
            }
        } finally {
            delete (globalThis as { window?: unknown }).window;
        }

        const handled = VOCABULARY.filter(type => !UNSUPPORTED.includes(type));
        expect([...report.supportedWebMessages].sort()).toEqual([...new Set(registeredTypes())].sort());
        expect([...report.supportedWebMessages].sort()).toEqual([...handled].sort());
        expect([...report.supportedAppMessages].sort()).toEqual(
            [...new Set(handled.map(type => WEB_MESSAGE_RESPONSE_TYPE[type]))].sort()
        );
    });

    it.each(registeredTypes())('answers %s with its mapped reply type', async type => {
        const sample = SAMPLE_REQUESTS[type as WebMessageType];
        expect(sample).toBeDefined();

        const reply = await createShell().send(type as WebMessageType, sample);

        expect(reply).toEqual(
            expect.objectContaining({ type: WEB_MESSAGE_RESPONSE_TYPE[type as WebMessageType], success: true })
        );
    });

    it.each(UNSUPPORTED)('answers unsupported %s with NOT_FOUND', async type => {
        const reply = await createShell().send(type as WebMessageType, {});

        expect(reply).toEqual(
            expect.objectContaining({ success: false, error: expect.objectContaining({ code: 'NOT_FOUND' }) })
        );
    });
});

describe('desktop bridge handlers', () => {
    it('raises an OS notification with the title, body and deeplink', async () => {
        const shell = createShell();

        await shell.send('ShowNotification', { title: 'Alex', body: 'hello', deeplink: 'chatic://room/1' });

        expect(shell.deps.showNotification).toHaveBeenCalledWith({
            title: 'Alex',
            body: 'hello',
            deeplink: 'chatic://room/1',
        });
    });

    it('answers FetchFcmToken with the token registration produced', async () => {
        const reply = await createShell().send('FetchFcmToken', {});

        expect(reply).toEqual(expect.objectContaining({ data: { token: 'fcm-token' } }));
    });

    it('accepts a SavePreference for the key it was sent', async () => {
        const reply = await createShell().send('SavePreference', { key: 'theme', value: 'dark' });

        expect(reply).toEqual(expect.objectContaining({ data: { key: 'theme', success: true } }));
    });

    it.each([true, false])('passes the count and overlay on and reports success=%s', async took => {
        const deps = createDeps();
        deps.setBadgeCount.mockReturnValue(took);

        const reply = await createShell(deps).send('SetBadgeCount', {
            count: 4,
            overlayIconDataUrl: 'data:image/png;base64,AA==',
        });

        expect(deps.setBadgeCount).toHaveBeenCalledWith(4, 'data:image/png;base64,AA==');
        expect(reply).toEqual(expect.objectContaining({ data: { success: took } }));
    });

    describe('device vault (nativeSecure)', () => {
        it('answers StorageGet with the vault snapshot', async () => {
            const reply = await createShell().send('StorageGet', { medium: 'nativeSecure' });

            expect(reply).toEqual(
                expect.objectContaining({ success: true, data: { status: 'available', values: { token: 'abc' } } })
            );
        });

        it('passes set and remove to the vault and reports whether the write landed', async () => {
            const deps = createDeps();
            (deps.secureStorage.save as jest.Mock).mockResolvedValue(false);

            const reply = await createShell(deps).send('StorageSave', {
                medium: 'nativeSecure',
                set: { a: '1' },
                remove: ['b'],
            });

            expect(deps.secureStorage.save).toHaveBeenCalledWith({ a: '1' }, ['b']);
            expect(reply).toEqual(expect.objectContaining({ success: true, data: { ok: false } }));
        });

        it('answers StorageClear once the vault is cleared', async () => {
            const deps = createDeps();

            const reply = await createShell(deps).send('StorageClear', { medium: 'nativeSecure' });

            expect(deps.secureStorage.clear).toHaveBeenCalled();
            expect(reply).toEqual(expect.objectContaining({ success: true, data: { ok: true } }));
        });

        it.each(['StorageGet', 'StorageSave', 'StorageClear'] as const)(
            'refuses %s for a medium the shell does not keep',
            async type => {
                const deps = createDeps();

                const reply = await createShell(deps).send(type, { medium: 'localStorage', set: {}, remove: [] });

                expect(reply).toEqual(
                    expect.objectContaining({ success: false, error: expect.objectContaining({ code: 'INVALID' }) })
                );
                expect(deps.secureStorage.get).not.toHaveBeenCalled();
                expect(deps.secureStorage.save).not.toHaveBeenCalled();
                expect(deps.secureStorage.clear).not.toHaveBeenCalled();
            }
        );

        it('refuses a StorageSave whose values are not strings', async () => {
            const deps = createDeps();

            const reply = await createShell(deps).send('StorageSave', {
                medium: 'nativeSecure',
                set: { a: 1 },
                remove: [],
            });

            expect(reply).toEqual(
                expect.objectContaining({ success: false, error: expect.objectContaining({ code: 'INVALID' }) })
            );
            expect(deps.secureStorage.save).not.toHaveBeenCalled();
        });
    });
});

describe('desktop bridge handlers with an engine session', () => {
    const engineOf = (owner: 'native' | 'web') => ({
        answer: jest.fn(async (type: string) =>
            owner === 'native'
                ? { ok: true as const, reply: { type: `On${type}`, success: true, data: { from: 'engine' } } }
                : { ok: false as const, code: 'NOT_FOUND' as const, message: 'The shell left the session to the page.' }
        ),
        beforePageVaultRead: jest.fn(async () => undefined),
        refusesPageVaultWrites: jest.fn(() => owner === 'native'),
    });

    it.each(['RuntimeHello', 'RuntimeCall', 'RuntimeSubscribe', 'RuntimeUnsubscribe', 'FetchSessionOwner'] as const)(
        'answers %s from the engine',
        async type => {
            const engine = engineOf('native');
            const reply = await createShell({ ...createDeps(), engine }).send(type, { probe: 1 });
            expect(engine.answer).toHaveBeenCalledWith(type, { probe: 1 });
            expect(reply).toEqual(
                expect.objectContaining({ type: `On${type}`, success: true, data: { from: 'engine' } })
            );
        }
    );

    it('answers NOT_FOUND when the shell left the session to the page', async () => {
        const reply = await createShell({ ...createDeps(), engine: engineOf('web') }).send('RuntimeHello', {});
        expect(reply).toEqual(
            expect.objectContaining({
                type: 'OnRuntimeHello',
                success: false,
                error: expect.objectContaining({ code: 'NOT_FOUND' }),
            })
        );
    });

    it('lets the engine hand the session back before the page reads the vault', async () => {
        let owner: 'native' | 'web' = 'native';
        const engine = {
            answer: jest.fn(),
            beforePageVaultRead: jest.fn(async () => {
                owner = 'web';
            }),
            refusesPageVaultWrites: jest.fn(() => owner === 'native'),
        };
        const deps = { ...createDeps(), engine };
        const reply = await createShell(deps).send('StorageGet', { medium: 'nativeSecure' });
        expect(engine.beforePageVaultRead).toHaveBeenCalled();
        expect(reply).toEqual(
            expect.objectContaining({ success: true, data: { status: 'available', values: { token: 'abc' } } })
        );
    });

    it('answers the vault as unavailable to a page while the engine owns the session', async () => {
        const deps = { ...createDeps(), engine: engineOf('native') };
        const reply = await createShell(deps).send('StorageGet', { medium: 'nativeSecure' });
        expect(deps.secureStorage.get).not.toHaveBeenCalled();
        expect(reply).toEqual(
            expect.objectContaining({
                success: true,
                data: { status: 'unavailable', reason: 'error', values: {} },
            })
        );
    });

    it.each(['StorageSave', 'StorageClear'] as const)('refuses %s while the engine holds the session', async type => {
        const deps = { ...createDeps(), engine: engineOf('native') };
        const reply = await createShell(deps).send(type, { medium: 'nativeSecure', set: { a: '1' }, remove: [] });
        expect(reply).toEqual(expect.objectContaining({ success: true, data: { ok: false } }));
        expect(deps.secureStorage.save).not.toHaveBeenCalled();
        expect(deps.secureStorage.clear).not.toHaveBeenCalled();
    });

    it("writes the vault for the page once the session is the page's", async () => {
        const deps = { ...createDeps(), engine: engineOf('web') };
        const reply = await createShell(deps).send('StorageSave', {
            medium: 'nativeSecure',
            set: { a: '1' },
            remove: [],
        });
        expect(deps.secureStorage.save).toHaveBeenCalledWith({ a: '1' }, []);
        expect(reply).toEqual(expect.objectContaining({ success: true, data: { ok: true } }));
    });
});
