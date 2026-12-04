import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const ANSWERED_LIKE_THE_PHONE = [
    'SavePreference',
    'FetchPreference',
    'DeletePreference',
    'StorageGet',
    'StorageSave',
    'StorageClear',
    'SaveConfigValue',
    'ClearConfigValue',
    'SetDebugMode',
    'SendLog',
    'FetchLogUploadQueue',
    'AckLogUploadQueue',
    'ClearLogUploadQueue',
    'FetchPendingReports',
    'AckPendingReports',
    'SendBootMetrics',
    'FetchBootRecords',
    'ClearBootRecords',
    'StartPerfTrace',
    'StopPerfTrace',
    'FetchBadgeCount',
    'FetchBadgeBase',
    'FetchPushMarks',
    'SetBadgeCount',
    'WriteTempFile',
    'StartFileTransfer',
    'CancelFileTransfer',
    'ListFileTransfers',
    'AckFileTransfers',
    'CopyToClipboard',
    'OpenURL',
    'FetchUrlMetadata',
    'OpenSubWebView',
    'CloseSubWebView',
    'StartAudioRecording',
    'StopAudioRecording',
    'PrepareVideo',
    'ReadVideoFrame',
];

export const ANSWERED_THE_DESKTOP_WAY = [
    'OAuthLogin',
    'FetchFcmToken',
    'FetchNativeStorageSummary',
    'ClearNativeCache',
    'FirstScreenReady',
    'OpenFile',
    'SaveFile',
    'OpenSettings',
    'SetCanGoBack',
    'CheckAppUpdate',
    'RequestPermission',
];

const CACHE = 'the web keeps its cache in IndexedDB under this shell';
const FILE_INPUT = 'the web picks files with its own file input';
const LATER = 'not answered yet';
const PHONE_ONLY = 'a phone-only feature';

export const NOT_ANSWERED = {
    FetchCacheData: CACHE,
    FetchManyCacheData: CACHE,
    FetchLastChatsData: CACHE,
    FetchAllCacheData: CACHE,
    SaveCacheData: CACHE,
    SaveAllCacheData: CACHE,
    DeleteCacheData: CACHE,
    DeleteAllCacheData: CACHE,
    ClearCacheData: CACHE,
    ClearCacheDataByChannel: CACHE,
    SearchGlobalCacheData: CACHE,
    FetchChatMediaCacheData: CACHE,
    CountChatMediaCacheData: CACHE,
    SaveChatMediaCacheData: CACHE,
    PickAttachments: FILE_INPUT,
    ReadAttachment: FILE_INPUT,
    OpenDocument: FILE_INPUT,
    DeleteFcmToken: LATER,
    OpenShareSheet: LATER,
    ShareFile: LATER,
    OAuthLogout: LATER,
    RuntimeHello: LATER,
    RuntimeCall: LATER,
    RuntimeSubscribe: LATER,
    RuntimeUnsubscribe: LATER,
    FetchSessionOwner: LATER,
    SetSessionOwner: LATER,
    SetDefaultSessionOwner: LATER,
    CreateDummyFile: PHONE_ONLY,
    DismissResumeOverlay: PHONE_ONLY,
    OpenStore: PHONE_ONLY,
    FetchShareIntake: PHONE_ONLY,
    ReleaseShareIntake: PHONE_ONLY,
    ApplyCustomZip: PHONE_ONLY,
    DisableCustomZip: PHONE_ONLY,
    FetchCustomZipStatus: PHONE_ONLY,
    FetchTestRecord: PHONE_ONLY,
    FetchAllTestRecords: PHONE_ONLY,
    SaveTestRecord: PHONE_ONLY,
    SaveAllTestRecords: PHONE_ONLY,
    ClearTestRecords: PHONE_ONLY,
    GetContacts: PHONE_ONLY,
    OpenCamera: PHONE_ONLY,
    OpenPhotoLibrary: PHONE_ONLY,
    ListPhotoAlbums: PHONE_ONLY,
    ListPhotos: PHONE_ONLY,
    ReadPhoto: PHONE_ONLY,
    KeepLibraryVideo: PHONE_ONLY,
    ManagePhotoSelection: PHONE_ONLY,
    SaveToPhotoLibrary: PHONE_ONLY,
    SendSms: PHONE_ONLY,
    FetchAppIcon: PHONE_ONLY,
    FetchAppIconList: PHONE_ONLY,
    ChangeAppIcon: PHONE_ONLY,
    TriggerHaptic: PHONE_ONLY,
    FetchProducts: PHONE_ONLY,
    FetchCurrentPurchases: PHONE_ONLY,
    Purchase: PHONE_ONLY,
    FinishPurchaseTransaction: PHONE_ONLY,
    OpenSubscriptionManagement: PHONE_ONLY,
};
export const MINI_APP_NOT_ANSWERED = {
    RuntimeHello: LATER,
    RuntimeCall: LATER,
    RuntimeSubscribe: LATER,
    RuntimeUnsubscribe: LATER,
    CopyToClipboard: LATER,
    OpenURL: LATER,
    OpenShareSheet: LATER,
    OpenSettings: LATER,
    SetCanGoBack: LATER,
    TriggerHaptic: PHONE_ONLY,
};

const ADDED_OVER_ELECTRON = ['OAuthLogin', 'OpenURL'];
const BUILT_IN = ['WebAppReady', 'Ping'];

const keysOf = (source, pattern) => [...source.matchAll(pattern)].map(match => match[1]);
const between = (source, start, end, file) => {
    const from = source.indexOf(start);
    const to = from < 0 ? -1 : source.indexOf(end, from);
    if (to < 0) throw new Error(`"${start}" … "${end}" not found in ${file}`);
    return source.slice(from, to);
};
export const phoneMainRequests = read => {
    const routerFile = 'apps/mobile/src/app/webview/hooks/useWebMessageRouter.ts';
    const router = between(read(routerFile), 'const handlerMap', 'Object.keys(handlerMap)', routerFile);
    const runtimeFile = 'apps/mobile/src/app/services/runtime/runtimeBridge.ts';
    const runtime = between(read(runtimeFile), 'type RuntimeMessage', ';', runtimeFile);
    return new Set([
        ...BUILT_IN,
        ...keysOf(router, /(?:^\s+|\{ )(\w+): (?:\w+|\(\)) =>/gm),
        ...keysOf(runtime, /'(\w+)'/g),
        ...keysOf(read('apps/mobile/src/app/webview/hooks/useSessionOwnerHandler.ts'), /registerHandler\('(\w+)'/g),
        ...keysOf(read('apps/mobile/src/app/webview/hooks/useWebViewNavigation.ts'), /registerHandler\('(\w+)'/g),
    ]);
};
export const phoneMiniAppRequests = read =>
    new Set([
        ...BUILT_IN,
        ...keysOf(read('apps/mobile/src/app/subWebView/subBridgeHandlers.ts'), /^ {8}(\w+): async/gm),
        ...keysOf(read('apps/mobile/src/app/subWebView/subWebViewRuntimeBridge.ts'), /^ {8}(Runtime\w+): async/gm),
    ]);

export const checkContract = ({ read, complete }) => {
    const problems = [];
    const electron = new Set([
        ...BUILT_IN,
        ...keysOf(read('apps/desktop/src/main/bridgeHandlers.ts'), /registerHandler\('(\w+)'/g),
        ...keysOf(read('libs/host/desktop/src/updater.ts'), /registerHandler\('(\w+)'/g),
    ]);
    const handledBlock = read('apps/desktop-tauri/src-tauri/src/handlers/mod.rs').match(
        /HANDLED: &\[&str\] = &\[([^\]]*)\]/
    );
    if (!handledBlock) throw new Error('HANDLED list not found in src-tauri/src/handlers/mod.rs');
    const tauri = new Set(keysOf(handledBlock[1], /"(\w+)"/g));
    const subviewSource = read('apps/desktop-tauri/src-tauri/src/handlers/subview.rs');
    const tauriMiniApp = new Set([
        ...BUILT_IN,
        ...keysOf(subviewSource, /register\(\s*"(\w+)"/g),
        ...keysOf(subviewSource, /\(\s*"(\w+)",\s*"On\w+"/g),
    ]);
    const phone = phoneMainRequests(read);
    const decided = new Map();
    for (const [group, names] of [
        ['answered like the phone', ANSWERED_LIKE_THE_PHONE],
        ['answered the desktop way', ANSWERED_THE_DESKTOP_WAY],
        ['not answered', Object.keys(NOT_ANSWERED)],
    ]) {
        for (const name of names) {
            if (decided.has(name)) problems.push(`${name} is both ${decided.get(name)} and ${group}`);
            decided.set(name, group);
            if (!phone.has(name)) {
                problems.push(`${name} is listed as ${group}, but the phone shell does not answer it`);
            }
            const handled = tauri.has(name);
            if (group === 'not answered' && handled) problems.push(`${name} is not answered, but Tauri lists it`);
            if (group !== 'not answered' && !handled) problems.push(`${name} is ${group}, but Tauri does not list it`);
        }
    }
    for (const name of phone) {
        if (!BUILT_IN.includes(name) && !decided.has(name)) {
            problems.push(`the phone shell answers ${name}, which has no desktop decision`);
        }
    }
    for (const name of tauri) {
        if (!BUILT_IN.includes(name) && !decided.has(name) && !electron.has(name)) {
            problems.push(`Tauri lists ${name}, which neither the phone shell nor Electron answers`);
        }
    }
    const phoneMiniApp = phoneMiniAppRequests(read);
    for (const name of phoneMiniApp) {
        const left = name in MINI_APP_NOT_ANSWERED;
        if (left && tauriMiniApp.has(name)) problems.push(`mini-app ${name} is not answered, but Tauri answers it`);
        if (!left && !tauriMiniApp.has(name)) {
            problems.push(`the phone mini-app shell answers ${name}, which has no desktop decision`);
        }
    }
    for (const name of Object.keys(MINI_APP_NOT_ANSWERED)) {
        if (!phoneMiniApp.has(name)) {
            problems.push(`mini-app ${name} is listed as not answered, but the phone does not answer it`);
        }
    }
    for (const name of ADDED_OVER_ELECTRON) {
        if (electron.has(name)) problems.push(`${name} is listed as an addition, but Electron answers it`);
    }
    if (complete) {
        for (const name of electron) if (!tauri.has(name)) problems.push(`Tauri does not handle ${name}`);
    }
    const tsResponses = new Map(
        [
            ...read('libs/foundation/bridge-messages/src/types/web-message-response.ts').matchAll(
                /^\s{4}(\w+): '(\w+)',$/gm
            ),
        ].map(m => [m[1], m[2]])
    );
    const rustResponses = new Map(
        [
            ...read('apps/desktop-tauri/crates/bridge-host/src/response_types.rs').matchAll(
                /\(\s*"(\w+)",\s*"(\w+)",?\s*\)/g
            ),
        ].map(m => [m[1], m[2]])
    );
    for (const [request, response] of tsResponses) {
        if (rustResponses.get(request) !== response) {
            problems.push(
                `response type of ${request}: TS ${response}, Rust ${rustResponses.get(request) ?? 'missing'}`
            );
        }
    }
    for (const request of rustResponses.keys()) {
        if (!tsResponses.has(request)) problems.push(`Rust response table has ${request}, which TS does not`);
    }

    const summary =
        `bridge contract ok: phone ${phone.size} (like the phone ${ANSWERED_LIKE_THE_PHONE.length}, ` +
        `desktop way ${ANSWERED_THE_DESKTOP_WAY.length}, not answered ${Object.keys(NOT_ANSWERED).length}, ` +
        `built in ${BUILT_IN.length}), mini-app ${phoneMiniApp.size}, Electron ${electron.size}, ` +
        `Tauri lists ${tauri.size}${complete ? ' (complete)' : ''}`;
    return { problems, summary };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const { problems, summary } = checkContract({
        read: relative => readFileSync(join(root, relative), 'utf8'),
        complete: process.argv.includes('--complete'),
    });
    if (problems.length > 0) {
        console.error(problems.join('\n'));
        process.exit(1);
    }
    console.log(summary);
}
