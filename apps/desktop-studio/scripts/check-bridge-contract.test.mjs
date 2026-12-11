import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkContract } from './check-bridge-contract.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ROUTER = 'apps/mobile/src/app/webview/hooks/useWebMessageRouter.ts';
const MINI_APP = 'apps/mobile/src/app/subWebView/subBridgeHandlers.ts';
const readWith = (file, edit) => relative => {
    const source = readFileSync(join(root, relative), 'utf8');
    return relative === file ? edit(source) : source;
};

test('the repository passes', () => {
    assert.deepEqual(checkContract({ read: readWith('', s => s), complete: true }).problems, []);
});

test('a request the phone answers without a desktop decision fails', () => {
    const read = readWith(ROUTER, source =>
        source.replace(
            'FetchFcmToken: message =>',
            'FakeRequest: message => handlersRef.current.fake(message),\n            FetchFcmToken: message =>'
        )
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        'the phone shell answers FakeRequest, which has no desktop decision',
    ]);
});

test('a request the phone mini-app shell answers without a desktop decision fails', () => {
    const read = readWith(MINI_APP, source =>
        source.replace(
            '        FinishSubWebView: async',
            '        FakeRequest: async () => ({}),\n        FinishSubWebView: async'
        )
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        'the phone mini-app shell answers FakeRequest, which has no desktop decision',
    ]);
});

test('a request the phone stops answering fails while it keeps a decision', () => {
    const read = readWith(ROUTER, source => source.replace(/\n\s+GetContacts: message => [^\n]+/, ''));
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        'GetContacts is listed as not answered, but the phone shell does not answer it',
    ]);
});

const NOTIFY = 'apps/desktop-studio/src-tauri/src/handlers/notify.rs';
const RUNTIME_LINK = 'apps/desktop-studio/src-tauri/src/runtime_link.rs';

test('a pushed event that is not an app message type fails', () => {
    const read = readWith(NOTIFY, source => source.replace('"OnNavigate"', '"OnNavigateTo"'));
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        `Tauri pushes OnNavigateTo (${NOTIFY}), which is not an AppMessageType`,
    ]);
});

test('a pushed event nothing on the web listens for fails', () => {
    const read = readWith('apps/web/src/app/bridge/audioRecorder.ts', source =>
        source.replace("onEvent('OnAudioRecordingEnded'", "onEvent('OnAudioRecordingStopped' as never")
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        'Tauri pushes OnAudioRecordingEnded (apps/desktop-studio/src-tauri/src/handlers/record.rs), ' +
            'which nothing in the main web listens for',
    ]);
});

test('a runtime push type outside the vocabulary fails', () => {
    const read = readWith(RUNTIME_LINK, source =>
        source.replace('"OnRuntimeEvent", ', '"OnRuntimeEvent", "OnRuntimeGone", ')
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        `Tauri pushes OnRuntimeGone (${RUNTIME_LINK}), which is not an AppMessageType`,
    ]);
});

test('a push whose type the check cannot read fails', () => {
    const read = readWith(NOTIFY, source => source.replace('"OnNavigate"', 'event_type'));
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        `${NOTIFY} pushes an event whose type is event_type, not a string the check can read`,
    ]);
});

test('the main web needs its own listener, not the mini-app SDK', () => {
    const read = readWith('apps/web/src/app/bridge/useHandleAppMessage.ts', source =>
        source.replaceAll("'OnBackPressed'", "'OnBackGone'")
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        'Tauri pushes OnBackPressed (apps/desktop-studio/src-tauri/src/handlers/back.rs), ' +
            'which nothing in the main web listens for',
    ]);
});

test('a mini-app push needs a listener in the mini-app SDK', () => {
    const read = readWith('libs/mini-app/sdk/src/chaticApps.ts', source =>
        source.replace("onPush('OnSubWebViewCloseRequested'", "onPush('OnSubWebViewGone' as never")
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        'Tauri pushes OnSubWebViewCloseRequested (apps/desktop-studio/src-tauri/src/handlers/subview.rs), ' +
            'which nothing in the mini-app SDK listens for',
    ]);
});

test('a push with a borrowed or built type fails', () => {
    for (const type of ['&kind', 'format!("On{}", name)']) {
        const read = readWith(NOTIFY, source => source.replace('"OnNavigate"', type));
        assert.deepEqual(checkContract({ read, complete: false }).problems, [
            `${NOTIFY} pushes an event whose type is ${type}, not a string the check can read`,
        ]);
    }
});

test('a second forwarding push in a forwarding file fails', () => {
    const read = readWith(RUNTIME_LINK, source =>
        source.replace(
            'pub fn install(',
            'fn other(app: &tauri::AppHandle, kind: &str) {\n    crate::bridge::push_event(app, kind, json!({}));\n}\n\npub fn install('
        )
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        `${RUNTIME_LINK} pushes an event whose type is kind, not a string the check can read`,
    ]);
});

test('a test-only module declared above real code does not hide it', () => {
    const read = readWith(
        NOTIFY,
        source => `#[cfg(test)]\nmod fixtures;\n${source.replace('"OnNavigate"', '"OnBogus"')}`
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, [
        `Tauri pushes OnBogus (${NOTIFY}), which is not an AppMessageType`,
    ]);
});

test('a push in test code is not counted', () => {
    const read = readWith('apps/desktop-studio/crates/bridge-host/src/host.rs', source =>
        source.replace(
            'mod tests {',
            'mod tests {\n    fn fake(host: &BridgeHost) {\n        host.push_event("OnFake", json!({}));\n    }'
        )
    );
    assert.deepEqual(checkContract({ read, complete: false }).problems, []);
});
