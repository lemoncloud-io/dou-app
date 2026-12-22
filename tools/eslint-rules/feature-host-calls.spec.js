'use strict';

const path = require('node:path');
const { RuleTester } = require('eslint');
const tsParser = require('@typescript-eslint/parser');

const rule = require('./feature-host-calls');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const at = file => path.join(REPO_ROOT, file);

const FEATURE = at('apps/web/src/app/features/channels/components/InviteCodeCard.tsx');
const LISTED = 'apps/desktop-web/src/app/features/chat/utils/imageActions.ts';
const FOLDER = 'apps/web/src/app/features/debug/overlay/';
const options = [
    {
        allowed: [
            { file: LISTED, uses: ['clipboard'], reason: 'image' },
            { file: FOLDER, uses: ['bridge-client'], reason: 'debug' },
        ],
    },
];

const error = messageId => ({ messageId });

new RuleTester({
    languageOptions: { parser: tsParser, ecmaVersion: 2022, sourceType: 'module' },
}).run('feature-host-calls', rule, {
    valid: [
        { code: 'void runtime.links.copyText(code); runtime.links.openUrl(url);', filename: FEATURE, options },
        { code: "import { runtime } from '@chatic/runtime-react';", filename: FEATURE, options },
        { code: 'editor.open(); dialog.open = true; navigator.share({ url });', filename: FEATURE, options },
        { code: 'await navigator.clipboard.write([item]);', filename: at(LISTED), options },
        {
            code: "import { webClient } from '@chatic/bridge-client';",
            filename: at(`${FOLDER}screens/IapScreen.tsx`),
            options,
        },
        { code: 'void 0;', filename: at(`${FOLDER}screens/Empty.tsx`), options },
    ],
    invalid: [
        { code: 'navigator.clipboard.writeText(code);', filename: FEATURE, options, errors: [error('clipboard')] },
        { code: 'navigator.clipboard?.writeText(code);', filename: FEATURE, options, errors: [error('clipboard')] },
        {
            code: 'window.navigator.clipboard.writeText(code);',
            filename: FEATURE,
            options,
            errors: [error('clipboard')],
        },
        { code: "window.open(url, '_blank');", filename: FEATURE, options, errors: [error('window.open')] },
        { code: 'globalThis.open(url);', filename: FEATURE, options, errors: [error('window.open')] },
        { code: "window['open'](url);", filename: FEATURE, options, errors: [error('window.open')] },
        {
            code: "import { hostProfile } from '@chatic/bridge-client';",
            filename: FEATURE,
            options,
            errors: [error('bridge-client')],
        },
        {
            code: "import type { HostProfile } from '@chatic/bridge-client/host';",
            filename: FEATURE,
            options,
            errors: [error('bridge-client')],
        },
        {
            code: "export { isNative } from '@chatic/bridge-client';",
            filename: FEATURE,
            options,
            errors: [error('bridge-client')],
        },
        {
            code: "await import('@chatic/bridge-client');",
            filename: FEATURE,
            options,
            errors: [error('bridge-client')],
        },
        {
            code: "import { webClient } from '@chatic/bridge-client'; navigator.clipboard.write([item]);",
            filename: at(LISTED),
            options,
            errors: [error('bridge-client')],
        },
        {
            code: 'void 0;',
            filename: at(LISTED),
            options,
            errors: [{ messageId: 'stale', data: { file: LISTED, use: 'clipboard' } }],
        },
    ],
});
