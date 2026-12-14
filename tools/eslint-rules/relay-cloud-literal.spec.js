'use strict';

const { RuleTester } = require('eslint');
const tsParser = require('@typescript-eslint/parser');

const rule = require('./relay-cloud-literal');

const literal = { messageId: 'literal' };

new RuleTester({
    languageOptions: {
        parser: tsParser,
        ecmaVersion: 2022,
        sourceType: 'module',
        parserOptions: { ecmaFeatures: { jsx: true } },
    },
}).run('relay-cloud-literal', rule, {
    valid: [
        'const cid = scope.cid || RELAY_CLOUD_ID;',
        'if (isRelayCloud(selectedCloudId)) go();',
        "const uid = scope.uid || 'default';",
        "const stableChannelId = channelId || 'default';",
        "const size: FontSize = 'default';",
        "const tone = isAlert ? 'alert' : 'default';",
        "if (location.key === 'default') back();",
        "const palette = read(KEYS.palette, PALETTES, 'default');",
        "switch (kind) { case 'default': break; }",
        "const decided = choice === 'default';",
        '<SystemNotice tone="default" />;',
        "const cloudflare = { region: 'default' }.region;",
        "const variant = isOwnCloud ? 'default' : 'outline';",
        "setCloudTab('default');",
        "const theme = { cloudTheme: 'default' };",
        "const cloudTheme = 'default';",
        '<Badge cloudVariant="default" />;',
    ],
    invalid: [
        { code: "if (selectedCloudId === 'default') go();", errors: [literal] },
        { code: "if ('default' !== cloud.cloudId) go();", errors: [literal] },
        { code: "const cid = scope.cid || 'default';", errors: [literal] },
        { code: "const cid = selectedCloudId ?? 'default';", errors: [literal] },
        { code: "const scope = `${activeCloudId ?? 'default'}:${placeId}`;", errors: [literal] },
        { code: "const isHome = (context.cid ?? 'default') === 'default';", errors: [literal, literal] },
        {
            code: "const cid = server.kind === 'cloud' ? server.cloudId : 'default';",
            errors: [literal],
        },
        {
            code: "const cid = selectedCloudId && selectedCloudId !== 'default' ? selectedCloudId : 'default';",
            errors: [literal, literal],
        },
        { code: "onSelectCloud('default');", errors: [literal] },
        { code: "store.saveSelectedCloudId('default');", errors: [literal] },
        { code: "const row = { cloudId: 'default' };", errors: [literal] },
        { code: "const row = { cid: 'default' as const };", errors: [literal] },
        { code: "const HOME_CLOUD_ID = 'default';", errors: [literal] },
        { code: "let activeCloud; activeCloud = 'default';", errors: [literal] },
        { code: "function f(cloudId = 'default') { return cloudId; }", errors: [literal] },
        { code: "switch (cloudId) { case 'default': break; }", errors: [literal] },
        { code: "if (socketCid !== 'default') go();", errors: [literal] },
        { code: "const ok = session.cloud?.cloudId !== 'default';", errors: [literal] },
        { code: "const cid = raw || 'default';", errors: [literal] },
        { code: "const row = { cloudId: x ?? 'default' };", errors: [literal] },
        { code: "let cloudId; cloudId = a || b || 'default';", errors: [literal] },
        { code: '<CloudTile cloudId="default" />;', errors: [literal] },
        { code: "<CloudTile cloudId={'default'} />;", errors: [literal] },
    ],
});
