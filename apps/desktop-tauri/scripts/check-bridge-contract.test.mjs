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
