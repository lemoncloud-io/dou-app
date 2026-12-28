import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const ANSWERED_LIKE_THE_PHONE = [
    'AckAppEvent',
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
    'RuntimeHello',
    'RuntimeCall',
    'RuntimeSubscribe',
    'RuntimeUnsubscribe',
    'FetchSessionOwner',
    'SetSessionOwner',
    'SetDefaultSessionOwner',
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
    CreateDummyFile: PHONE_ONLY,
    ClearRoomNotifications: PHONE_ONLY,
    DismissResumeOverlay: PHONE_ONLY,
    OpenStore: PHONE_ONLY,
    FetchShareIntake: PHONE_ONLY,
    ReleaseShareIntake: PHONE_ONLY,
    SaveShareDestinations: PHONE_ONLY,
    ApplyCustomZip: PHONE_ONLY,
    DisableCustomZip: PHONE_ONLY,
    FetchCustomZipStatus: PHONE_ONLY,
    FetchTestRecord: PHONE_ONLY,
    FetchAllTestRecords: PHONE_ONLY,
    SaveTestRecord: PHONE_ONLY,
    SaveAllTestRecords: PHONE_ONLY,
    ClearTestRecords: PHONE_ONLY,
    GetPermissionStatus: PHONE_ONLY,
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
const MAIN_PAGE_BUILT_IN = ['AckAppEvent'];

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
        ...MAIN_PAGE_BUILT_IN,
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

const TAURI_SOURCES = ['apps/desktop-studio/src-tauri/src', 'apps/desktop-studio/crates'];
const APP_MESSAGE_TYPES = 'libs/foundation/bridge-messages/src/types/app-message';
const MAIN_LISTENERS = ['apps/web/src', 'libs'];
const MINI_APP_LISTENERS = ['libs/mini-app/sdk/src'];
const NOT_LISTENERS = [
    /\.(test|spec|stories)\.tsx?$/,
    /\.d\.ts$/,
    /\/mock\.ts$/,
    /^libs\/foundation\/bridge-messages\//,
    /^libs\/host\/desktop\//,
];
const NOT_MAIN_LISTENERS = [/^libs\/mini-app\//];
const SKIPPED_FOLDERS = new Set(['target', 'node_modules', 'dist', 'out-tsc', 'coverage']);
const MINI_APP_PUSHES = 'apps/desktop-studio/src-tauri/src/handlers/subview.rs';
const FORWARDED_PUSHES = {
    'apps/desktop-studio/src-tauri/src/bridge.rs': {
        call: 'bridge.host.push_event(event_type, data)',
        types: () => [],
    },
    'apps/desktop-studio/src-tauri/src/runtime_link.rs': {
        call: 'crate::bridge::push_event(&host, kind, data)',
        types: source => {
            const block = source.match(/PUSHED_TYPES: &\[&str\] = &\[([^\]]*)\]/);
            if (!block) throw new Error('PUSHED_TYPES not found in src-tauri/src/runtime_link.rs');
            return keysOf(block[1], /"(\w+)"/g);
        },
    },
};

const walk = (directory, keep) =>
    readdirSync(join(root, directory), { withFileTypes: true }).flatMap(entry => {
        if (SKIPPED_FOLDERS.has(entry.name) || entry.name.startsWith('.')) return [];
        const path = `${directory}/${entry.name}`;
        if (entry.isDirectory()) return walk(path, keep);
        return keep(path) ? [path] : [];
    });
const isListener = extra => path =>
    /\.tsx?$/.test(path) && ![...NOT_LISTENERS, ...extra].some(pattern => pattern.test(path));
export const listFiles = () => ({
    rust: TAURI_SOURCES.flatMap(directory => walk(directory, path => path.endsWith('.rs'))),
    appMessages: walk(APP_MESSAGE_TYPES, path => path.endsWith('.ts')),
    mainListeners: MAIN_LISTENERS.flatMap(directory => walk(directory, isListener(NOT_MAIN_LISTENERS))),
    miniAppListeners: MINI_APP_LISTENERS.flatMap(directory => walk(directory, isListener([]))),
});

const closingOf = (source, open) => {
    let depth = 0;
    for (let at = open; at < source.length; at += 1) {
        const char = source[at];
        if (char === '"') {
            at += 1;
            while (at < source.length && source[at] !== '"') at += source[at] === '\\' ? 2 : 1;
        } else if ('([{'.includes(char)) {
            depth += 1;
        } else if (')]}'.includes(char)) {
            depth -= 1;
            if (depth === 0) return at;
        }
    }
    throw new Error(`unbalanced brackets after offset ${open}`);
};
const splitArguments = text => {
    const parts = [];
    let depth = 0;
    let from = 0;
    for (let at = 0; at < text.length; at += 1) {
        const char = text[at];
        if (char === '"') {
            at += 1;
            while (at < text.length && text[at] !== '"') at += text[at] === '\\' ? 2 : 1;
        } else if ('([{'.includes(char)) {
            depth += 1;
        } else if (')]}'.includes(char)) {
            depth -= 1;
        } else if (char === ',' && depth === 0) {
            parts.push(text.slice(from, at).trim());
            from = at + 1;
        }
    }
    parts.push(text.slice(from).trim());
    return parts;
};
const withoutTestModules = source => {
    const found = source.match(/#\[cfg\(test\)\]\s*mod \w+\s*\{/);
    return found ? source.slice(0, found.index) : source;
};
export const pushCalls = source => {
    const code = withoutTestModules(source);
    return [...code.matchAll(/(\.)?\bpush_event\(/g)]
        .filter(match => !/\bfn\s+$/.test(code.slice(0, match.index)))
        .map(match => {
            const open = match.index + match[0].length - 1;
            const close = closingOf(code, open);
            const args = splitArguments(code.slice(open + 1, close));
            const method = match[1] === '.';
            const start = code.slice(0, match.index).search(/[\w.:&]*$/);
            return {
                text: code.slice(start, close + 1).replace(/\s+/g, ' '),
                method,
                type: method ? args[0] : args[1],
            };
        });
};

export const tauriPushes = (read, files) => {
    const pushed = new Map();
    const problems = [];
    const add = (type, file, to) => {
        const entry = pushed.get(type) ?? { files: new Set(), to: new Set() };
        entry.files.add(file);
        entry.to.add(to);
        pushed.set(type, entry);
    };
    for (const file of files) {
        const source = read(file);
        for (const call of pushCalls(source)) {
            const to = call.method && file === MINI_APP_PUSHES ? 'mini-app' : 'main';
            const literal = call.type?.match(/^"(\w+)"$/);
            if (literal) {
                add(literal[1], file, to);
                continue;
            }
            const forwarded = FORWARDED_PUSHES[file];
            if (forwarded?.call !== call.text) {
                problems.push(`${file} pushes an event whose type is ${call.type}, not a string the check can read`);
                continue;
            }
            for (const type of forwarded.types(source)) add(type, file, to);
        }
    }
    return { pushed, problems };
};

export const checkContract = ({ read, complete, files = listFiles() }) => {
    const problems = [];
    const electron = new Set([
        ...BUILT_IN,
        ...MAIN_PAGE_BUILT_IN,
        ...keysOf(read('apps/desktop/src/main/bridgeHandlers.ts'), /registerHandler\('(\w+)'/g),
        ...keysOf(read('libs/host/desktop/src/updater.ts'), /registerHandler\('(\w+)'/g),
    ]);
    const handledBlock = read('apps/desktop-studio/src-tauri/src/handlers/mod.rs').match(
        /HANDLED: &\[&str\] = &\[([^\]]*)\]/
    );
    if (!handledBlock) throw new Error('HANDLED list not found in src-tauri/src/handlers/mod.rs');
    const tauri = new Set(keysOf(handledBlock[1], /"(\w+)"/g));
    const subviewSource = read('apps/desktop-studio/src-tauri/src/handlers/subview.rs');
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
            ...read('apps/desktop-studio/crates/bridge-host/src/response_types.rs').matchAll(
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

    const { pushed, problems: unreadable } = tauriPushes(read, files.rust);
    problems.push(...unreadable);
    const appMessageTypes = new Set(files.appMessages.flatMap(file => keysOf(read(file), /^ {4}(\w+): /gm)));
    const listeners = {
        main: { label: 'the main web', sources: files.mainListeners.map(read) },
        'mini-app': { label: 'the mini-app SDK', sources: files.miniAppListeners.map(read) },
    };
    for (const [type, { files: from, to }] of pushed) {
        const where = [...from].join(', ');
        if (!appMessageTypes.has(type)) {
            problems.push(`Tauri pushes ${type} (${where}), which is not an AppMessageType`);
            continue;
        }
        for (const page of to) {
            if (!listeners[page].sources.some(source => source.includes(`'${type}'`))) {
                problems.push(`Tauri pushes ${type} (${where}), which nothing in ${listeners[page].label} listens for`);
            }
        }
    }

    const summary =
        `bridge contract ok: phone ${phone.size} (like the phone ${ANSWERED_LIKE_THE_PHONE.length}, ` +
        `desktop way ${ANSWERED_THE_DESKTOP_WAY.length}, not answered ${Object.keys(NOT_ANSWERED).length}, ` +
        `built in ${BUILT_IN.length}), mini-app ${phoneMiniApp.size}, Electron ${electron.size}, ` +
        `Tauri lists ${tauri.size}${complete ? ' (complete)' : ''}, Tauri pushes ${pushed.size}`;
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
