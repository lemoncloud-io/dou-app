import nx from '@nx/eslint-plugin';
import unusedImports from 'eslint-plugin-unused-imports';
import importPlugin from 'eslint-plugin-import';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import appCallPartAllowlist from './tools/eslint-rules/app-call-part-allowlist.js';
import hostFactsAllowlist from './tools/eslint-rules/host-facts-allowlist.js';
import featureHostCallsAllowlist from './tools/eslint-rules/feature-host-calls-allowlist.js';

/**
 * The log areas, read out of `@chatic/logger`'s own list so this file never holds a second copy.
 * A config cannot import TypeScript, so the array literal is read as text; if that ever finds
 * nothing, loading the config fails rather than letting every tag through unchecked.
 */
const LOG_AREAS = (() => {
    const source = readFileSync(new URL('./libs/foundation/logger/src/core/areas.ts', import.meta.url), 'utf8');
    const body = source.match(/export const LOG_AREAS = \[([\s\S]*?)\] as const;/)?.[1] ?? '';
    const areas = [...body.matchAll(/'([a-z0-9_]+)'/g)].map(match => match[1]);
    if (!areas.length)
        throw new Error('eslint.config.mjs: no LOG_AREAS found in libs/foundation/logger/src/core/areas.ts');
    return new Set(areas);
})();

const LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);

/**
 * Warns about a tag the trigger catalogue does not have: a tag is one event, `<area>.<event>`.
 *
 * A warning, not an error — call sites move to event tags one area at a time, and until they do the
 * old area-only tags (`SOCKET`) are expected. Reads only a string literal as `logger.<level>`'s first
 * argument; a tag held in a variable is not checked.
 *
 * Options: `events` — the catalogue's event tags. While it is empty only the area is checked, which
 * is the state until the catalogue's event names are settled.
 */
const logTagCatalogRule = {
    meta: {
        type: 'suggestion',
        schema: [
            {
                type: 'object',
                properties: { events: { type: 'array', items: { type: 'string' } } },
                additionalProperties: false,
            },
        ],
        messages: {
            legacyTag: "'{{tag}}' is an area-only tag. Use an event tag '<area>.<event>' from the trigger catalogue.",
            unknownArea: "'{{tag}}' is in area '{{area}}', which the trigger catalogue does not have.",
            unknownEvent: "'{{tag}}' is not an event the trigger catalogue lists.",
        },
    },
    create(context) {
        const events = new Set(context.options[0]?.events ?? []);
        return {
            CallExpression(node) {
                const { callee } = node;
                if (callee.type !== 'MemberExpression' || callee.computed) return;
                if (callee.object.type !== 'Identifier' || callee.object.name !== 'logger') return;
                if (callee.property.type !== 'Identifier' || !LOG_LEVELS.has(callee.property.name)) return;

                const first = node.arguments[0];
                let tag;
                if (first?.type === 'Literal' && typeof first.value === 'string') tag = first.value;
                else if (first?.type === 'TemplateLiteral' && first.expressions.length === 0)
                    tag = first.quasis[0].value.cooked;
                if (!tag) return;

                const dot = tag.indexOf('.');
                const area = dot > 0 ? tag.slice(0, dot) : tag.toLowerCase();
                if (!LOG_AREAS.has(area)) {
                    context.report({ node: first, messageId: 'unknownArea', data: { tag, area } });
                } else if (dot <= 0) {
                    context.report({ node: first, messageId: 'legacyTag', data: { tag } });
                } else if (events.size && !events.has(tag)) {
                    context.report({ node: first, messageId: 'unknownEvent', data: { tag } });
                }
            },
        };
    },
};

// ---------------------------------------------------------------------------------------------------
// Two ways a block in this file goes quiet without an error. Read both before adding one.
//
// 1. A glob that names a repo path needs `basePath: REPO_ROOT`.
//
//    ESLint resolves a block's `files` and `ignores` against the directory of the config file it
//    loaded — not of the file the block is written in. Lint runs per project: the `lint` target is
//    `eslint .` with the project as its working directory, in CI and in the commit hook alike. A
//    project with no config of its own loads this file, and `libs/**` means what it says. A project
//    with its own `eslint.config.mjs` spreads this array into that file, and there the same glob is
//    read as `libs/<name>/libs/**`: the block reaches no file, and an `ignores` written that way
//    exempts none. `basePath` pins a block's globs to a directory wherever the array ends up, so
//    every block below that names `apps/…` or `libs/…` carries it. A block whose globs all start
//    with `**/` needs nothing.
//
// 2. Two restrictions under one rule name have to share one options list.
//
//    A later block that gives a rule options for a file replaces the earlier ones; it does not add
//    to them. `no-restricted-globals`, `-properties` and `-syntax` each hold several unrelated bans, so
//    a second block naming one of them for an overlapping set of files switches the first ban off
//    there. Write both lists into the later block — the desktop-web block at the end of this file
//    does, and so does `webStorageBanAfterReact` for nx's `flat/react` preset, which sets all three.
//
// Either way, check a new block where lint really runs — from a project that has its own config:
//
//     cd libs/core/data/local && npx eslint --print-config src/index.ts
// ---------------------------------------------------------------------------------------------------
const REPO_ROOT = path.dirname(fileURLToPath(import.meta.url));

/**
 * The direction the runtime's layers depend in, read from the `nx.tags` in each package's
 * `package.json`. `libs/runtime/core/docs/layers/README.md` draws the layers and says why each edge points the
 * way it does; in short:
 *
 * - `layer:core-lib` — session, transport, sync, auth, data. Platform-neutral. They know nothing
 *   above them: no runtime, no adapter, no React surface, and no UI framework at all.
 * - `layer:foundation` — logger, config, perf, http, storage, bridge-messages: what the core libs
 *   and the runtime are built on. They depend on one another and on nothing else.
 * - `layer:runtime` — `@chatic/runtime`, the headless runtime: the engine that collects the ports and
 *   assembles the runtime, the remote connection across a bridge, the app API (the engine holder, the
 *   commands and reads, the same `runtime` with no hook group) and the declaration. Its folders keep
 *   their own direction, engine ← remote ← api ← declare, held by `libs/runtime/core/src/layering.test.ts`.
 *   It sits on the core libs, the contracts and the foundation and nothing else. An allow-list, not a
 *   deny-list; `layer:contract` is `@chatic/ports`, types only. A new dependency is tagged on purpose
 *   rather than slipping in untagged. No UI library, react-query or zustand.
 * - `layer:adapter` — the packages that fill the ports for one platform (`@chatic/runtime-web`,
 *   `@chatic/runtime-mobile`, `@chatic/checkout-web`), and the cache engines they build on (`@chatic/db-*`: IndexedDB, the
 *   shell's SQLite over the bridge, Web Storage). Nothing in the runtime depends on them; they never reach up into the
 *   binding, and a port is not UI, so no React either. They do depend on `layer:runtime`: an
 *   app's declaration (`defineRuntime`, `startRuntime`) lives there, and each adapter package hands
 *   it on beside its own adapters, so an app's entry imports one package. The edge never points the
 *   other way — `layer:runtime`'s allow-list has no `layer:adapter`.
 * - `layer:binding` — `@chatic/runtime-react`, what React apps import: the headless runtime plus the hooks.
 *   It never imports an adapter directly (an allow-list): which platform fills the ports is the entry's.
 * - `layer:bridge` — `@chatic/bridge-client`, `@chatic/bridge-host`, `@chatic/fake-shell`, `@chatic/chatic-apps-sdk`:
 *   the transport across the WebView boundary — the web-side client, the shell-side host and the `webClient` singleton, built on the foundation alone. The core libs and the runtime may not
 *   depend on it: none of what they hold — the session, the sockets, sync, the data layer, the
 *   assembly — is specific to a WebView, and an import of it would tie them to that boundary. What a
 *   page's bridge answers reaches them through a port its adapter fills, and `logger`, the one name
 *   they used to take from it, is `@chatic/logger`'s. (The message vocabulary,
 *   `@chatic/bridge-messages`, is `layer:foundation`: it carries no transport.)
 * - `layer:ui` — the component libraries and what draws with them: `@chatic/design-system-primitives`,
 *   `@chatic/design-system-chat-core` and `@chatic/design-system-theme`. The runtime side — core libs,
 *   the runtime and the adapters — may not depend on one; a UI library is the apps'
 *   and the React surface's to render, `@chatic/assets` included. It takes the foundation, `@chatic/data-model` and other UI libraries only.
 * - `platform:*` — where a package runs: `any`, `web`, `mobile`, `desktop`, `node`. One depends on
 *   `platform:any` and its own platform only; `web` may not pull React Native in, `node` neither React nor React
 *   Native, and `mobile` may not reach a `web` package through a lib in between either. `formfactor:mobile` and `formfactor:desktop`
 *   never depend on each other. `layer:feature` takes the foundation, the contracts and the runtime; `layer:app` any library layer. A project under apps/ or
 *   libs/ with no tag on one of the three axes fails lint (`@nx/workspace-project-tags`).
 *
 * `notDependOnLibsWithTags` also follows the target's own dependencies, so a core lib cannot reach
 * an adapter through a lib in between. `onlyDependOnLibsWithTags` checks direct dependencies only.
 */
const REACT_IMPORTS = ['react', 'react/*', 'react-dom', 'react-dom/*'];
const REACT_NATIVE_IMPORTS = ['react-native', 'react-native-*', '@react-native*'];
const UI_FRAMEWORK_IMPORTS = [...REACT_IMPORTS, ...REACT_NATIVE_IMPORTS];

const runtimeLayerConstraints = [
    {
        sourceTag: 'layer:core-lib',
        notDependOnLibsWithTags: [
            'layer:contract',
            'layer:adapter',
            'layer:runtime',
            'layer:binding',
            'layer:bridge',
            'layer:ui',
        ],
        bannedExternalImports: UI_FRAMEWORK_IMPORTS,
    },
    {
        // An allow-list too: the runtime's own allow-list checks its direct dependencies only, so a
        // foundation package that took an untagged one would carry it into the assembly unseen.
        sourceTag: 'layer:foundation',
        onlyDependOnLibsWithTags: ['layer:foundation'],
    },
    {
        sourceTag: 'layer:contract',
        onlyDependOnLibsWithTags: ['layer:foundation', 'layer:core-lib'],
        notDependOnLibsWithTags: ['layer:bridge', 'layer:ui'],
        bannedExternalImports: UI_FRAMEWORK_IMPORTS,
    },
    {
        sourceTag: 'layer:adapter',
        // `layer:runtime` is within reach on purpose (the declaration API), and so is `layer:bridge`: a
        // page's ports are read across it. The binding and the UI libraries are not.
        notDependOnLibsWithTags: ['layer:binding', 'layer:ui'],
        // React only: the native adapter is made of React Native modules, so which native framework
        // an adapter may use is its platform tag's call, not this layer's.
        bannedExternalImports: REACT_IMPORTS,
    },
    {
        // React, react-query and zustand are what @chatic/runtime-react keeps; this layer is the part
        // that would work unchanged under another UI library, or none.
        sourceTag: 'layer:runtime',
        onlyDependOnLibsWithTags: ['layer:core-lib', 'layer:contract', 'layer:foundation', 'layer:runtime'],
        // Already outside the allow-list; named so the ban survives a change to it, and because this
        // one also follows the dependencies of what the allow-list lets in.
        notDependOnLibsWithTags: ['layer:bridge', 'layer:ui'],
        bannedExternalImports: [...UI_FRAMEWORK_IMPORTS, '@tanstack/*', 'zustand', 'zustand/*'],
    },
    {
        sourceTag: 'layer:binding',
        onlyDependOnLibsWithTags: [
            'layer:foundation',
            'layer:core-lib',
            'layer:contract',
            'layer:runtime',
            'layer:binding',
            'layer:bridge',
            'layer:ui',
        ],
    },
    {
        sourceTag: 'layer:ui',
        onlyDependOnLibsWithTags: ['layer:foundation', 'layer:core-lib', 'layer:ui'],
        notDependOnLibsWithTags: ['layer:adapter', 'layer:runtime', 'layer:binding', 'layer:bridge', 'layer:feature'],
    },
    {
        sourceTag: 'layer:bridge',
        onlyDependOnLibsWithTags: ['layer:foundation', 'layer:bridge'],
    },
    {
        sourceTag: 'layer:feature',
        onlyDependOnLibsWithTags: ['layer:foundation', 'layer:contract', 'layer:runtime', 'layer:feature'],
        bannedExternalImports: UI_FRAMEWORK_IMPORTS,
    },
    {
        sourceTag: 'layer:app',
        onlyDependOnLibsWithTags: [
            'layer:foundation',
            'layer:core-lib',
            'layer:contract',
            'layer:runtime',
            'layer:adapter',
            'layer:bridge',
            'layer:binding',
            'layer:ui',
            'layer:feature',
        ],
    },
    {
        sourceTag: 'platform:any',
        onlyDependOnLibsWithTags: ['platform:any'],
    },
    {
        sourceTag: 'platform:web',
        onlyDependOnLibsWithTags: ['platform:any', 'platform:web'],
        bannedExternalImports: REACT_NATIVE_IMPORTS,
    },
    {
        sourceTag: 'platform:mobile',
        onlyDependOnLibsWithTags: ['platform:any', 'platform:mobile'],
        notDependOnLibsWithTags: ['platform:web'],
    },
    {
        sourceTag: 'platform:desktop',
        onlyDependOnLibsWithTags: ['platform:any', 'platform:desktop'],
    },
    {
        sourceTag: 'platform:node',
        onlyDependOnLibsWithTags: ['platform:any', 'platform:node'],
        bannedExternalImports: UI_FRAMEWORK_IMPORTS,
    },
    {
        sourceTag: 'formfactor:any',
        notDependOnLibsWithTags: ['formfactor:mobile', 'formfactor:desktop'],
    },
    {
        sourceTag: 'formfactor:mobile',
        notDependOnLibsWithTags: ['formfactor:desktop'],
    },
    {
        sourceTag: 'formfactor:desktop',
        notDependOnLibsWithTags: ['formfactor:mobile'],
    },
];

/**
 * The calls that wire the runtime together, and the one file allowed to make them. Each hands a
 * package what it runs on and replaces whatever it held before. Not here: what an app sets up for
 * itself before the runtime (`configurePerfTraces`, `setStorageAdapter`, `setLogContextProvider`)
 * and the reaction an app registers through `runtime.session` — those are the app's own choices.
 */
const RUNTIME_WIRING = {
    calls: [
        { object: 'sessionStores', name: 'configure' },
        { object: 'runtimeStores', name: 'configure' },
        { object: 'signedOutAppKeys', name: 'register' },
        { name: 'configureSessionStore' },
        { object: 'credentialRecovery', name: 'register' },
        { object: 'transportPlatform', name: 'configure' },
        { object: 'authPlatform', name: 'configure' },
        { object: 'localCachePlatform', name: 'configure' },
        { object: 'foregroundPlatform', name: 'configure' },
        { name: 'configureDataRuntime' },
        { object: 'authRepositorySource', name: 'provide' },
        { object: 'syncDataGraph', name: 'provide' },
    ],
    allowedFiles: ['libs/runtime/core/src/engine/createRuntime.ts'],
};

const DATA_SUBPACKAGES = ['@chatic/data-model', '@chatic/data-api', '@chatic/data-local', '@chatic/data-repositories'];

const DATA_LAYER_MESSAGE = 'The data packages stand model ← api · local ← repositories — see libs/core/data/README.md.';

/**
 * The packages closed to everything but the runtime modules, and the inner paths closed to everything —
 * the shared block of `@typescript-eslint/no-restricted-imports` below says why. Held here because a
 * block that sets the rule again for narrower files (the app block) replaces these lists and has to
 * carry them.
 */
const CLOSED_PATHS = [
    {
        name: '@chatic/session',
        message:
            'Read the session through `runtime.session` from @chatic/runtime-react. @chatic/session is for the runtime modules — see libs/core/session/README.md.',
    },
    {
        name: '@chatic/auth',
        message:
            'Use the session through `runtime.session` from @chatic/runtime-react. @chatic/auth is for the runtime modules — see libs/core/auth/README.md.',
    },
    {
        name: '@chatic/sync',
        message:
            'Register sync through `runtime.sync` from @chatic/runtime-react. @chatic/sync is for the runtime modules — see libs/core/sync/README.md.',
    },
    {
        name: '@chatic/transport',
        message:
            'Reach sockets and HTTP through `runtime` from @chatic/runtime-react. @chatic/transport is for the runtime modules — see libs/core/transport/README.md.',
    },
];

const CLOSED_PATTERNS = [
    {
        group: ['@chatic/data-model/*', '@chatic/data-api/*', '@chatic/data-local/*', '@chatic/data-repositories/*'],
        message: 'Import a data package from its barrel. Paths inside it are closed — see libs/core/data/README.md.',
    },
    {
        group: ['@chatic/runtime/api/*/*'],
        message:
            'Read the runtime through `runtime` from @chatic/runtime-react. Inside @chatic/runtime/api only its entries are open — see libs/runtime/core/README.md.',
    },
    {
        group: ['@chatic/session/*'],
        message:
            'Read the session through `runtime.session` from @chatic/runtime-react. @chatic/session is for the runtime modules — see libs/core/session/README.md.',
    },
    {
        group: ['@chatic/auth/*'],
        message:
            'Use the session through `runtime.session` from @chatic/runtime-react. @chatic/auth is for the runtime modules — see libs/core/auth/README.md.',
    },
    {
        group: ['@chatic/sync/*'],
        message:
            'Register sync through `runtime.sync` from @chatic/runtime-react. @chatic/sync is for the runtime modules — see libs/core/sync/README.md.',
    },
    {
        group: ['@chatic/transport/*'],
        message:
            'Reach sockets and HTTP through `runtime` from @chatic/runtime-react. @chatic/transport is for the runtime modules — see libs/core/transport/README.md.',
    },
    {
        group: ['@chatic/runtime/engine/*'],
        message:
            'Import the engine from @chatic/runtime/engine. Paths inside it are closed — see libs/runtime/core/README.md.',
    },
];

const dataPaths = open => [
    ...CLOSED_PATHS.filter(path => !DATA_SUBPACKAGES.includes(path.name)),
    ...[...DATA_SUBPACKAGES, '@chatic/data-local/testing']
        .filter(name => !open.includes(name))
        .map(name => ({ name, message: DATA_LAYER_MESSAGE })),
];

const DATA_TEST_PATTERNS = CLOSED_PATTERNS.map(pattern =>
    pattern.group.includes('@chatic/data-local/*')
        ? { ...pattern, group: [...pattern.group, '!@chatic/data-local/testing'] }
        : pattern
);

const CONTRACT_PATHS = [
    {
        name: '@chatic/bridge-messages',
        message:
            'A contract speaks in domain types, not bridge payloads. Define the shape in @chatic/ports — see libs/contracts/ports/README.md.',
    },
];

const CONTRACT_PATTERNS = [
    ...CLOSED_PATTERNS,
    {
        group: ['@chatic/bridge-messages/*'],
        message:
            'A contract speaks in domain types, not bridge payloads. Define the shape in @chatic/ports — see libs/contracts/ports/README.md.',
    },
    {
        group: ['@chatic/*', '!@chatic/bridge-messages'],
        allowTypeImports: true,
        message: 'A contract takes types only from the packages below it — see libs/contracts/ports/README.md.',
    },
];

const SETTINGS_MESSAGE =
    "Read and write settings through `runtime.settings` from @chatic/runtime-react. @chatic/config is wired in the app's src/config/ and main.tsx.";
const DATA_MESSAGE =
    "Reach the data layer through `runtime` from @chatic/runtime-react (its repositories, hooks and `runtime.<port>`). The data packages are named only in the app's src/config/.";
const ADAPTER_MESSAGE =
    "Import the runtime from @chatic/runtime-react. Which adapter fills a port is the app's declaration's choice, in src/config/, started from main.tsx.";
const DB_MESSAGE =
    "The cache engine is the app's declaration's choice, in src/config/. Read the cache through `runtime` from @chatic/runtime-react.";
const UI_KIT_MESSAGE =
    'Import from @chatic/design-system-primitives, its entry; its folders are not its public surface (ADR-0377).';
const HOST_MESSAGE = 'Read the host ports as `runtime.<port>` from @chatic/runtime-react; @chatic/host is gone.';
const BINDING_MESSAGE =
    'A React app imports the runtime from @chatic/runtime-react (and its fake from @chatic/runtime-react/testing): the same `runtime` with the hook groups on it. @chatic/runtime is the headless entry, for consumers with no React.';

/**
 * What an app's call part may not import: everything it needs from the runtime arrives through
 * `@chatic/runtime-react` (`runtime`, `runtime.settings`, `runtime.<port>`), and the packages that build the
 * runtime are named only where the app chooses them — its declaration in `src/config/` and its entry,
 * `src/main.tsx`. The shared lists are carried too (see `CLOSED_PATHS`); the data packages' inner paths
 * get this block's message, because the packages are closed here as well.
 */
const APP_CALL_PART_PATHS = [
    ...CLOSED_PATHS.filter(path => !DATA_SUBPACKAGES.includes(path.name)),
    { name: '@chatic/host', message: HOST_MESSAGE },
    { name: '@chatic/config', message: SETTINGS_MESSAGE },
    ...DATA_SUBPACKAGES.map(name => ({ name, message: DATA_MESSAGE })),
    { name: '@chatic/runtime-web', message: ADAPTER_MESSAGE },
    { name: '@chatic/runtime-hybrid-web', message: ADAPTER_MESSAGE },
    { name: '@chatic/runtime-mobile', message: ADAPTER_MESSAGE },
    { name: '@chatic/runtime', message: BINDING_MESSAGE },
];

const APP_CALL_PART_PATTERNS = [
    ...CLOSED_PATTERNS.filter(pattern => !pattern.group.includes('@chatic/data-model/*')),
    { group: ['@chatic/host/*'], message: HOST_MESSAGE },
    { group: ['@chatic/config/*'], message: SETTINGS_MESSAGE },
    {
        group: ['@chatic/data-model/*', '@chatic/data-api/*', '@chatic/data-local/*', '@chatic/data-repositories/*'],
        message: DATA_MESSAGE,
    },
    {
        group: ['@chatic/runtime-web/*', '@chatic/runtime-hybrid-web/*', '@chatic/runtime-mobile/*'],
        message: ADAPTER_MESSAGE,
    },
    { group: ['@chatic/db-*'], message: DB_MESSAGE },
    { group: ['@chatic/runtime/*'], message: BINDING_MESSAGE },
];

const readProject = root => {
    const read = file => {
        try {
            return JSON.parse(readFileSync(path.join(REPO_ROOT, root, file), 'utf8'));
        } catch {
            return null;
        }
    };
    const project = read('project.json');
    const pkg = read('package.json');
    const tags = [...new Set([...(project?.tags ?? []), ...(pkg?.nx?.tags ?? [])])];
    return tags.length ? { root, name: pkg?.name ?? project?.name, tags } : null;
};

const PROJECT_SEARCH_SKIPS = new Set(['node_modules', 'dist', 'out', 'src', 'ios', 'android', 'target']);

const projectsUnder = dir =>
    readdirSync(path.join(REPO_ROOT, dir), { withFileTypes: true })
        .filter(entry => entry.isDirectory() && !PROJECT_SEARCH_SKIPS.has(entry.name) && !entry.name.startsWith('.'))
        .flatMap(entry => {
            const root = `${dir}/${entry.name}`;
            const project = readProject(root);
            return [...(project ? [project] : []), ...projectsUnder(root)];
        });

const LIB_PROJECTS = projectsUnder('libs');

const NATIVE_HOST_ADAPTERS = {
    'platform:mobile': ['@chatic/runtime-mobile', '@chatic/db-sqlite', '@chatic/db-sqlite-op'],
};

for (const [platform, names] of Object.entries(NATIVE_HOST_ADAPTERS)) {
    for (const name of names) {
        const lib = LIB_PROJECTS.find(project => project.name === name);
        if (
            !lib?.tags.includes('layer:adapter') ||
            !(lib.tags.includes(platform) || lib.tags.includes('platform:any'))
        ) {
            throw new Error(
                `eslint.config.mjs: ${name} is opened to ${platform} apps but is not a layer:adapter package for ${platform} or platform:any`
            );
        }
    }
}

const ownAdapters = app =>
    new Set(
        Object.entries(NATIVE_HOST_ADAPTERS)
            .filter(([platform]) => app.tags.includes(platform))
            .flatMap(([, names]) => names)
    );

const openPatterns = (patterns, open) =>
    patterns
        .map(pattern => ({
            ...pattern,
            group: pattern.group.flatMap(entry => {
                if ([...open].some(name => entry === `${name}/*`)) return [];
                if (!entry.endsWith('-*')) return [entry];
                const prefix = entry.slice(0, -1);
                if (![...open].some(name => name.startsWith(prefix))) return [entry];
                return LIB_PROJECTS.map(lib => lib.name)
                    .filter(name => name.startsWith(prefix) && !open.has(name))
                    .flatMap(name => [name, `${name}/*`]);
            }),
        }))
        .filter(pattern => pattern.group.length > 0);

// An app's call part reaches the runtime through @chatic/runtime-react alone — the lists say what and
// why. The declaration and the entry that starts it are the exceptions, and so is the one test
// helper that seeds settings for the tests (`src/testing/settings.ts`). Tests that only
// `jest.mock` one of these packages need no exception: a mock is not an import.
const APP_CALL_PART_BLOCKS = projectsUnder('apps')
    .filter(app => app.tags.includes('layer:app') && existsSync(path.join(REPO_ROOT, app.root, 'src/config')))
    .flatMap(app => {
        const open = ownAdapters(app);
        const patterns = openPatterns(APP_CALL_PART_PATTERNS, open);
        const rule = opened => [
            'error',
            {
                paths: APP_CALL_PART_PATHS.filter(entry => !open.has(entry.name) && !opened.includes(entry.name)),
                patterns: app.tags.includes('formfactor:desktop')
                    ? [...patterns, { group: ['@chatic/design-system-primitives/*'], message: UI_KIT_MESSAGE }]
                    : patterns,
            },
        ];
        return [
            {
                basePath: REPO_ROOT,
                files: [`${app.root}/src/**/*.ts`, `${app.root}/src/**/*.tsx`],
                ignores: [
                    `${app.root}/src/config/**`,
                    `${app.root}/src/main.tsx`,
                    ...(existsSync(path.join(REPO_ROOT, app.root, 'src/testing/settings.ts'))
                        ? [`${app.root}/src/testing/settings.ts`]
                        : []),
                ],
                rules: { '@typescript-eslint/no-restricted-imports': rule([]) },
            },
            ...appCallPartAllowlist
                .filter(entry => entry.file.startsWith(`${app.root}/`))
                .map(entry => {
                    const source = readFileSync(path.join(REPO_ROOT, entry.file), 'utf8');
                    const stale = entry.opens.filter(name => !source.includes(`from '${name}'`));
                    if (stale.length > 0) {
                        throw new Error(
                            `eslint.config.mjs: ${entry.file} no longer imports ${stale.join(', ')}; take it off tools/eslint-rules/app-call-part-allowlist.js`
                        );
                    }
                    return {
                        basePath: REPO_ROOT,
                        files: [entry.file],
                        rules: { '@typescript-eslint/no-restricted-imports': rule(entry.opens) },
                    };
                }),
        ];
    });

const STORAGE_MESSAGE =
    "Reach web storage through a store from the storage family (@chatic/storage-*) — take the one your app's `app/storage` hands out (`deviceStore`, `tabStore`, …); see libs/storage/README.md.";

// Web storage is reached only through the storage family's stores: a domain declares the store it
// needs and the entry point (`resolveStorageStores`) chooses it, so no other code may name
// `localStorage`/`sessionStorage` itself — and zustand's `persist`, which falls back to
// `localStorage` when given no storage, must name one. It covers every app and every lib; an app that
// only runs in a browser builds its stores once in its own `app/storage`. Tests seed web storage
// directly and are left out, and so are the e2e suites and the shell adapter, which stand outside the
// app and play the browser or the native shell around it.
const WEB_STORAGE_BAN_SCOPE = {
    basePath: REPO_ROOT,
    files: ['apps/*/src/**/*.ts', 'apps/*/src/**/*.tsx', 'libs/**/*.ts', 'libs/**/*.tsx'],
    ignores: [
        '**/*.spec.ts',
        '**/*.spec.tsx',
        '**/*.test.ts',
        '**/*.test.tsx',
        '**/testing/**',
        'apps/*-e2e/**',
        'apps/shell-adapter/**',
        'libs/storage/**',
        'libs/mini-app/sdk/**',
    ],
};

const STORAGE_GLOBALS = [
    { name: 'localStorage', message: STORAGE_MESSAGE },
    { name: 'sessionStorage', message: STORAGE_MESSAGE },
];

/**
 * The core packages — session, transport, sync, auth, data — run in the native process as well as in a
 * page, so none of them may read a page's globals: what the platform answers comes in through a port
 * the platform's adapter fills (`@chatic/runtime-web` in a page, `@chatic/runtime-mobile` in the native
 * process). Four of them also compile without the DOM's types; the data packages still declare their
 * IndexedDB port in IndexedDB's own types, so for them this list is the only check. Listed by name, because `no-restricted-globals` has no "everything
 * a page has"; these are the ones a runtime is tempted by.
 */
const CORE_LIB_SOURCES = ['core/session', 'core/transport', 'core/sync', 'core/auth', 'core/data/*'].map(
    name => `libs/${name}/src/**/*.ts`
);

const PAGE_GLOBAL_MESSAGE =
    'The core packages run outside a page too. Take what the platform answers through a port its adapter fills — see libs/runtime/core/README.md.';

const PAGE_GLOBALS = [
    'window',
    'self',
    'document',
    'navigator',
    'location',
    'history',
    'indexedDB',
    'WebSocket',
    'XMLHttpRequest',
    'alert',
    'confirm',
].map(name => ({ name, message: PAGE_GLOBAL_MESSAGE }));

const STORAGE_PROPERTIES = [
    { object: 'window', property: 'localStorage', message: STORAGE_MESSAGE },
    { object: 'window', property: 'sessionStorage', message: STORAGE_MESSAGE },
    { object: 'globalThis', property: 'localStorage', message: STORAGE_MESSAGE },
    { object: 'globalThis', property: 'sessionStorage', message: STORAGE_MESSAGE },
];

const PERSIST_WITHOUT_STORAGE = {
    selector:
        "CallExpression[callee.name='persist'][arguments.length>=2] > ObjectExpression:last-child:not(:has(Property[key.name='storage']))",
    message:
        "Give zustand's `persist` a `storage` — left out, it writes `localStorage` directly. Use `persistStorageOver(deviceStore)` from your app's `app/storage`.",
};

// Native `title` tooltips wait on the browser (a second or more, restarting on every mouse move) and
// ignore the app's TooltipProvider — desktop-web hints go through `Hint`.
const NATIVE_TITLE_TOOLTIP = {
    selector: "JSXOpeningElement[name.name=/^[a-z]/] > JSXAttribute[name.name='title']",
    message: 'Use `Hint` from @chatic/design-system-components-desktop instead of a native `title` tooltip.',
};

const E2E_LOCATOR_RESTRICTIONS = [
    {
        selector: "CallExpression[callee.property.name='locator'][arguments.0.type=/^(Literal|TemplateLiteral)$/]",
        message:
            'Find the element by role, label, placeholder, text or test id (`getByRole`, `getByLabel`, `getByPlaceholder`, `getByText`, `getByTestId`), not a CSS or XPath selector. Keep a selector only with `// eslint-disable-next-line no-restricted-syntax -- <reason>`.',
    },
    {
        selector: "CallExpression[callee.object.property.name='mouse'][callee.property.name=/^(click|dblclick)$/]",
        message: 'Click a locator (`getByRole(...).click()`), not a screen coordinate.',
    },
    {
        selector:
            "CallExpression[callee.property.name=/^(click|dblclick)$/] > ObjectExpression > Property[key.name='position']",
        message:
            'Click the element, not a point inside it. Keep `position` only where the point is the input, with `// eslint-disable-next-line no-restricted-syntax -- <reason>`.',
    },
];

/** What nx's `flat/react` preset lists under one of the `no-restricted-*` rules, severity left off. */
const reactPresetRestrictions = rule => {
    const entry = nx.configs['flat/react'].findLast(config => config.rules?.[rule])?.rules[rule];
    return Array.isArray(entry) ? entry.slice(1) : [];
};

/**
 * The web-storage ban for a lib whose config spreads nx's `flat/react` preset after this array.
 *
 * The preset sets the same three rules the ban uses (confusing browser globals, `require.ensure`,
 * `with`), and coming later it replaces the ban's lists with its own. This block holds both, so a
 * lib that adds it after the preset keeps the preset's restrictions and gets the ban back. One list
 * has one severity, so the preset's `with` warning is an error in these files. Its scope is the
 * ban's own, so it does nothing in a project the ban leaves out.
 */
export const webStorageBanAfterReact = {
    ...WEB_STORAGE_BAN_SCOPE,
    rules: {
        'no-restricted-globals': ['error', ...reactPresetRestrictions('no-restricted-globals'), ...STORAGE_GLOBALS],
        'no-restricted-properties': [
            'error',
            ...reactPresetRestrictions('no-restricted-properties'),
            ...STORAGE_PROPERTIES,
        ],
        'no-restricted-syntax': ['error', ...reactPresetRestrictions('no-restricted-syntax'), PERSIST_WITHOUT_STORAGE],
    },
};

export default [
    ...nx.configs['flat/base'],
    ...nx.configs['flat/typescript'],
    ...nx.configs['flat/javascript'],
    {
        basePath: REPO_ROOT,
        ignores: ['**/dist', '**/out-tsc', 'apps/desktop/out', '**/vite.config.*.timestamp*', '**/public', '**/target'],
    },
    {
        plugins: {
            import: importPlugin,
            'unused-imports': unusedImports,
            'react-hooks': reactHooks,
        },
    },
    {
        files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
        rules: {
            '@nx/enforce-module-boundaries': [
                'error',
                {
                    enforceBuildableLibDependency: true,
                    allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?[jt]s$'],
                    // Vitest specs load the runtime fake with `await import('@chatic/runtime-react/testing')`
                    // inside `vi.mock`, because a hoisted factory cannot use a static import. The rule
                    // reads that as `@chatic/runtime-react` being lazy-loaded and then flags every static
                    // import of the facade in the app. No app loads the facade lazily.
                    checkDynamicDependenciesExceptions: ['@chatic/runtime-react'],
                    depConstraints: [
                        {
                            sourceTag: '*',
                            onlyDependOnLibsWithTags: ['*'],
                        },
                        ...runtimeLayerConstraints,
                    ],
                },
            ],
        },
    },
    {
        files: ['**/*.ts', '**/*.tsx', '**/*.cts', '**/*.mts', '**/*.js', '**/*.jsx', '**/*.cjs', '**/*.mjs'],
        rules: {
            '@typescript-eslint/no-empty-object-type': 'off',
            '@typescript-eslint/no-empty-interface': 'off',
            '@typescript-eslint/no-explicit-any': 'off',
            'no-unused-vars': 'off',
            curly: ['error', 'multi-line'],
            '@typescript-eslint/consistent-type-imports': ['error', { prefer: 'type-imports' }],
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
            'unused-imports/no-unused-imports': 'error',
            'unused-imports/no-unused-vars': [
                'warn',
                {
                    vars: 'all',
                    varsIgnorePattern: '^_',
                    args: 'after-used',
                    argsIgnorePattern: '^_',
                },
            ],
        },
    },
    {
        // The data packages are a headless data layer whose whole safety story is that everything
        // outside them sees their barrels and nothing else — that is what lets each be rearranged with
        // no blast radius outside it. The invariant used to be a grep in the lib README; this is the
        // same check, run on every lint. It holds inside `libs/core/data` too, where relative paths
        // are how a package's files talk.
        //
        // `@chatic/session`, `@chatic/transport`, `@chatic/sync` and `@chatic/auth` are closed to
        // everything but the runtime modules cut from @chatic/runtime. The session barrel sells the raw
        // stores, because the use cases write them; the transport barrel sells the socket manager and
        // the HTTP gateways; the sync barrel sells the manager and the refusal writers; the auth barrel
        // sells the session writers and the renewers. An app that imported one could go around the use
        // cases built on them. Apps read all four through `runtime`. A lib config that extends this
        // one and may import one of the packages — transport, sync, auth, @chatic/runtime, and the two
        // adapters runtime-web and runtime-mobile — sets the rule again for its own files.
        //
        // No package is exempt here, `libs/core/session` included: it passes the whole list, its own name
        // among it. An `ignores` for it would open more than its own name — the other runtime modules —
        // so a package that needs an opening writes it in its own config.
        files: ['**/*.ts', '**/*.tsx'],
        rules: {
            '@typescript-eslint/no-restricted-imports': ['error', { paths: CLOSED_PATHS, patterns: CLOSED_PATTERNS }],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['libs/core/data/model/src/**/*.ts'],
        rules: {
            '@typescript-eslint/no-restricted-imports': ['error', { paths: dataPaths([]), patterns: CLOSED_PATTERNS }],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['libs/core/data/api/src/**/*.ts', 'libs/core/data/local/src/**/*.ts'],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                { paths: dataPaths(['@chatic/data-model']), patterns: CLOSED_PATTERNS },
            ],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['libs/core/data/repositories/src/**/*.ts'],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                {
                    paths: dataPaths(['@chatic/data-model', '@chatic/data-api', '@chatic/data-local']),
                    patterns: CLOSED_PATTERNS,
                },
            ],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['libs/core/data/repositories/src/**/*.test.ts'],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                {
                    paths: dataPaths([
                        '@chatic/data-model',
                        '@chatic/data-api',
                        '@chatic/data-local',
                        '@chatic/data-local/testing',
                    ]),
                    patterns: DATA_TEST_PATTERNS,
                },
            ],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['libs/contracts/**/*.{ts,tsx,mts,cts}'],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                { paths: CONTRACT_PATHS, patterns: CONTRACT_PATTERNS },
            ],
        },
    },
    ...APP_CALL_PART_BLOCKS,
    {
        // Log tags against the trigger catalogue. Warnings only (see the rule). Tests are left out —
        // their tags are fixtures — and so are the two desktop apps, which are outside this round of
        // tag changes.
        basePath: REPO_ROOT,
        files: ['apps/**/*.ts', 'apps/**/*.tsx', 'libs/**/*.ts', 'libs/**/*.tsx'],
        ignores: [
            '**/*.spec.ts',
            '**/*.spec.tsx',
            '**/*.test.ts',
            '**/*.test.tsx',
            'apps/desktop/**',
            'apps/desktop-web/**',
        ],
        plugins: { 'dou-logging': { rules: { 'log-tag-catalog': logTagCatalogRule } } },
        rules: {
            'dou-logging/log-tag-catalog': 'warn',
        },
    },
    {
        files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts', '**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'],
        rules: {
            '@nx/workspace-ratchet': 'error',
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['{apps,libs}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}'],
        rules: {
            '@nx/workspace-project-tags': ['error', { axes: ['layer', 'platform', 'formfactor'] }],
        },
    },
    {
        // The runtime's wiring calls are made in one file, the assembly point; the rule says why.
        // Every glob starts with `**/`, so no `basePath`. Tests wire packages up on purpose and are
        // left out.
        files: ['**/*.ts', '**/*.tsx'],
        ignores: ['**/*.spec.ts', '**/*.spec.tsx', '**/*.test.ts', '**/*.test.tsx', '**/testing/**', '**/__mocks__/**'],
        rules: {
            // tools/eslint-rules/runtime-wiring-call.js
            '@nx/workspace-runtime-wiring-call': ['error', RUNTIME_WIRING],
        },
    },
    {
        // Asking the host what it is — `isNative()`, a `CHATIC_APP_*` global — belongs to
        // `@chatic/bridge-client`; features reach the host through the ports the app's runtime declaration
        // publishes (`runtime.<port>`). The rule
        // says why; the allow-list (tools/eslint-rules/host-facts-allowlist.js) starts with every file
        // that did it and shrinks as each domain moves onto its port. Tests and fakes play the host on
        // purpose and are left out. The shells only write the globals, which the rule does not report.
        files: ['**/*.ts', '**/*.tsx'],
        ignores: ['**/*.spec.ts', '**/*.spec.tsx', '**/*.test.ts', '**/*.test.tsx', '**/testing/**', '**/__mocks__/**'],
        rules: {
            // tools/eslint-rules/host-facts.js
            '@nx/workspace-host-facts': ['error', { allowedFiles: hostFactsAllowlist }],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['apps/*/src/app/features/**/*.ts', 'apps/*/src/app/features/**/*.tsx'],
        ignores: ['**/*.spec.ts', '**/*.spec.tsx', '**/*.test.ts', '**/*.test.tsx', '**/testing/**', '**/__mocks__/**'],
        rules: {
            '@nx/workspace-feature-host-calls': ['error', { allowed: featureHostCallsAllowlist }],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['{apps,libs}/**/*.{ts,tsx}'],
        ignores: [
            '**/*.spec.ts',
            '**/*.spec.tsx',
            '**/*.test.ts',
            '**/*.test.tsx',
            '**/testing/**',
            '**/__mocks__/**',
            'libs/core/data/model/src/channelScope.ts',
        ],
        rules: {
            '@nx/workspace-relay-cloud-literal': 'error',
        },
    },
    {
        // A feature calls a host port's members; it does not ask which side (`kind`) does the work. The
        // declaration part (`src/config/`) builds the ports and may read it; tests play a host. Every
        // port with a choice is listed (checkout's `kind` names its method, not a side).
        files: ['**/*.ts', '**/*.tsx'],
        ignores: [
            '**/*.spec.ts',
            '**/*.spec.tsx',
            '**/*.test.ts',
            '**/*.test.tsx',
            '**/testing/**',
            '**/__mocks__/**',
            'apps/*/src/config/**',
        ],
        rules: {
            // tools/eslint-rules/host-port-kind.js
            '@nx/workspace-host-port-kind': [
                'error',
                { ports: ['media', 'files', 'links', 'appShell', 'signIn', 'diagnostics', 'push'] },
            ],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['apps/web/src/**/*.tsx', 'libs/design-system/**/*.tsx'],
        ignores: ['**/*.spec.tsx', '**/*.test.tsx', '**/*.stories.tsx', '**/testing/**', '**/__mocks__/**'],
        plugins: { 'jsx-a11y': jsxA11y },
        rules: {
            'jsx-a11y/click-events-have-key-events': 'error',
            'jsx-a11y/no-static-element-interactions': ['error', { handlers: ['onClick'] }],
            'jsx-a11y/no-noninteractive-element-interactions': ['error', { handlers: ['onClick'] }],
            '@nx/workspace-icon-button-label': ['error', { components: ['Button'] }],
            'jsx-a11y/control-has-associated-label': 'error',
            'jsx-a11y/label-has-associated-control': ['error', { controlComponents: ['Switch'], depth: 3 }],
            'jsx-a11y/anchor-has-content': 'error',
            'jsx-a11y/alt-text': 'error',
            'jsx-a11y/aria-props': 'error',
            'jsx-a11y/role-has-required-aria-props': 'error',
        },
    },
    {
        // The web-storage ban — its reasons and its scope are at `WEB_STORAGE_BAN_SCOPE` above.
        ...WEB_STORAGE_BAN_SCOPE,
        rules: {
            'no-restricted-globals': ['error', ...STORAGE_GLOBALS],
            'no-restricted-properties': ['error', ...STORAGE_PROPERTIES],
            'no-restricted-syntax': ['error', PERSIST_WITHOUT_STORAGE],
        },
    },
    {
        // Page globals in the core packages — see `PAGE_GLOBALS`. After the web-storage ban and carrying
        // its list too: a later block that sets the same rule replaces its options for these files.
        basePath: REPO_ROOT,
        files: CORE_LIB_SOURCES,
        ignores: WEB_STORAGE_BAN_SCOPE.ignores,
        rules: {
            'no-restricted-globals': ['error', ...STORAGE_GLOBALS, ...PAGE_GLOBALS],
        },
    },
    {
        // No native `title` tooltip in desktop-web — every .tsx file, tests included.
        basePath: REPO_ROOT,
        files: [
            'apps/desktop-web/src/**/*.tsx',
            'libs/design-system/components/desktop/src/**/*.tsx',
            'libs/design-system/patterns/desktop/src/**/*.tsx',
        ],
        rules: {
            'no-restricted-syntax': ['error', NATIVE_TITLE_TOOLTIP],
        },
    },
    {
        // The block above sets `no-restricted-syntax` for files the web-storage ban covers too, which
        // takes the ban's `persist` check off them. This one puts both back on those files.
        basePath: REPO_ROOT,
        files: ['apps/desktop-web/src/**/*.tsx'],
        ignores: WEB_STORAGE_BAN_SCOPE.ignores,
        rules: {
            'no-restricted-syntax': ['error', PERSIST_WITHOUT_STORAGE, NATIVE_TITLE_TOOLTIP],
        },
    },
    {
        basePath: REPO_ROOT,
        files: ['apps/web-e2e/**/*.ts', 'apps/desktop-web-e2e/**/*.ts'],
        rules: {
            'no-restricted-syntax': ['error', ...E2E_LOCATOR_RESTRICTIONS],
        },
    },
];
