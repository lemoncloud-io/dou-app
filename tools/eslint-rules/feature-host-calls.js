'use strict';

const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const GLOBAL_OBJECTS = new Set(['window', 'globalThis', 'self']);
const BRIDGE = '@chatic/bridge-client';
const USES = ['clipboard', 'window.open', 'bridge-client'];

const unwrap = node => {
    let current = node;
    while (
        current &&
        (current.type === 'TSAsExpression' ||
            current.type === 'TSTypeAssertion' ||
            current.type === 'TSNonNullExpression' ||
            current.type === 'TSSatisfiesExpression' ||
            current.type === 'ChainExpression')
    ) {
        current = current.expression;
    }
    return current;
};

const propertyName = member => {
    if (!member.computed && member.property.type === 'Identifier') return member.property.name;
    if (member.computed && member.property.type === 'Literal' && typeof member.property.value === 'string') {
        return member.property.value;
    }
    return undefined;
};

const isIdentifier = (node, names) => {
    const inner = unwrap(node);
    return inner?.type === 'Identifier' && names.has(inner.name);
};

const isNavigator = node => {
    const inner = unwrap(node);
    if (isIdentifier(inner, new Set(['navigator']))) return true;
    return (
        inner?.type === 'MemberExpression' &&
        isIdentifier(inner.object, GLOBAL_OBJECTS) &&
        propertyName(inner) === 'navigator'
    );
};

const isBridgeSource = source =>
    source?.type === 'Literal' &&
    typeof source.value === 'string' &&
    (source.value === BRIDGE || source.value.startsWith(`${BRIDGE}/`));

module.exports = {
    meta: {
        type: 'problem',
        docs: {
            description:
                'App feature code copies, opens links and reaches the host through runtime.<port>, not navigator.clipboard, window.open or @chatic/bridge-client.',
        },
        schema: [
            {
                type: 'object',
                properties: {
                    allowed: {
                        type: 'array',
                        items: {
                            type: 'object',
                            properties: {
                                file: { type: 'string' },
                                uses: { type: 'array', items: { enum: USES }, minItems: 1 },
                                reason: { type: 'string' },
                            },
                            required: ['file', 'uses', 'reason'],
                            additionalProperties: false,
                        },
                    },
                },
                required: ['allowed'],
                additionalProperties: false,
            },
        ],
        messages: {
            clipboard:
                'Copy through runtime.links.copyText from @chatic/runtime-react, which answers false or throws where the host cannot copy; navigator.clipboard is the page clipboard and misses the native one. See tools/eslint-rules/README.md#feature-host-calls.',
            'window.open':
                "Open a link through runtime.links.openUrl from @chatic/runtime-react; window.open is the page's own and a shell hands links to the system browser instead. See tools/eslint-rules/README.md#feature-host-calls.",
            'bridge-client':
                'App feature code reaches the host through runtime.<port> from @chatic/runtime-react, not @chatic/bridge-client. A fact no port answers yet is a port change first. See tools/eslint-rules/README.md#feature-host-calls.',
            stale: '{{file}} no longer uses {{use}}; take it off tools/eslint-rules/feature-host-calls-allowlist.js.',
        },
    },
    create(context) {
        const { allowed } = context.options[0];
        const file = path.relative(REPO_ROOT, context.filename).split(path.sep).join('/');
        const entries = allowed.filter(entry =>
            entry.file.endsWith('/') ? file.startsWith(entry.file) : file === entry.file
        );
        const opened = new Set(entries.flatMap(entry => entry.uses));
        const seen = new Set();
        const report = (node, use) => {
            seen.add(use);
            if (!opened.has(use)) context.report({ node, messageId: use });
        };
        const checkSource = node => {
            if (isBridgeSource(node.source)) report(node, 'bridge-client');
        };
        return {
            ImportDeclaration: checkSource,
            ExportNamedDeclaration: checkSource,
            ExportAllDeclaration: checkSource,
            ImportExpression: checkSource,
            MemberExpression(node) {
                const name = propertyName(node);
                if (name === 'clipboard' && isNavigator(node.object)) report(node, 'clipboard');
                if (name === 'open' && isIdentifier(node.object, GLOBAL_OBJECTS)) report(node, 'window.open');
            },
            'Program:exit'(program) {
                for (const entry of entries) {
                    if (entry.file.endsWith('/')) continue;
                    for (const use of entry.uses) {
                        if (!seen.has(use)) context.report({ node: program, messageId: 'stale', data: { file, use } });
                    }
                }
            },
        };
    },
};
