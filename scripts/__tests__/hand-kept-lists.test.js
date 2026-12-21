'use strict';

const lists = require('../hand-kept-lists');

const WORKFLOWS = {
    '.github/workflows/build-desktop.yml': ['@chatic/desktop', 'cli'],
    '.github/workflows/cli-windows.yml': ['cli'],
    '.github/workflows/desktop-studio.yml': ['desktop-studio'],
    '.github/workflows/revert-ratchet.yml': [],
};

const KNOWN_SYNC_CHECK_GAPS = [
    'apps/desktop/tsconfig.json: missing libs/bridge/client/tsconfig.json',
    'apps/desktop/tsconfig.json: missing libs/bridge/host/tsconfig.json',
    'apps/desktop/tsconfig.json: missing libs/mini-app/host/tsconfig.json',
    'apps/desktop/tsconfig.json: missing libs/mini-app/protocol/tsconfig.json',
    'apps/desktop/tsconfig.json: missing libs/runtime/core/tsconfig.json',
    'apps/desktop/tsconfig.json: missing libs/storage/safe-storage/tsconfig.json',
    'apps/desktop/tsconfig.json: stale libs/bridge/client/tsconfig.lib.json',
    'apps/desktop/tsconfig.json: stale libs/bridge/host/tsconfig.lib.json',
    'apps/desktop/tsconfig.json: stale libs/mini-app/host/tsconfig.lib.json',
    'apps/desktop/tsconfig.json: stale libs/mini-app/protocol/tsconfig.lib.json',
    'apps/desktop/tsconfig.json: stale libs/storage/safe-storage/tsconfig.lib.json',
    'tsconfig.json: missing apps/desktop/tsconfig.json',
    'tsconfig.json: missing docs/infra/deep-linking/firebase-functions/tsconfig.json',
];

const KNOWN_TSCONFIG_PATH_GAPS = [];

const KNOWN_JEST_MAPPER_GAPS = [];

const KNOWN_WORKSPACE_GAPS = [
    'docs/infra/deep-linking/firebase-functions: in no workspace',
    'libs/bridge/client: in no workspace',
    'libs/bridge/host: in no workspace',
    'libs/checkout/store: in no workspace',
    'libs/checkout/web: in no workspace',
    'libs/contracts/ports: in no workspace',
    'libs/core/data/api: in no workspace',
    'libs/core/data/local: in no workspace',
    'libs/core/data/model: in no workspace',
    'libs/core/data/repositories: in no workspace',
    'libs/db/bridge: in no workspace',
    'libs/db/indexeddb: in no workspace',
    'libs/db/memory: in no workspace',
    'libs/db/sqlite: in no workspace',
    'libs/db/sqlite-node: in no workspace',
    'libs/db/sqlite-op: in no workspace',
    'libs/design-system/assets: in no workspace',
    'libs/design-system/chat/core: in no workspace',
    'libs/design-system/chat/mobile: in no workspace',
    'libs/design-system/components: in no workspace',
    'libs/design-system/components/desktop: in no workspace',
    'libs/design-system/components/mobile: in no workspace',
    'libs/design-system/patterns/desktop: in no workspace',
    'libs/design-system/patterns/mobile: in no workspace',
    'libs/design-system/primitives: in no workspace',
    'libs/design-system/theme: in no workspace',
    'libs/design-system/tokens: in no workspace',
    'libs/design-system/tokens/desktop: in no workspace',
    'libs/design-system/tokens/mobile: in no workspace',
    'libs/foundation/format: in no workspace',
    'libs/host/desktop: in no workspace',
    'libs/host/mobile: in no workspace',
    'libs/host/node: in no workspace',
    'libs/host/web/browser: in no workspace',
    'libs/host/web/desktop-shell: in no workspace',
    'libs/host/web/mobile-shell: in no workspace',
    'libs/mini-app/host: in no workspace',
    'libs/mini-app/protocol: in no workspace',
    'libs/push/desktop: in no workspace',
    'libs/push/mobile: in no workspace',
    'libs/runtime/react: in no workspace',
    'libs/sign-in/mobile: in no workspace',
    'libs/storage/compose: in no workspace',
    'libs/storage/file: in no workspace',
    'libs/storage/keychain: in no workspace',
    'libs/storage/memory: in no workspace',
    'libs/storage/mmkv: in no workspace',
    'libs/storage/safe-storage: in no workspace',
    'libs/storage/vault-bridge: in no workspace',
    'libs/storage/web-local: in no workspace',
    'libs/subscription/ui: in no workspace',
];

const KNOWN_WORKFLOW_FILTER_GAPS = [];

const KNOWN_REVIEW_GLOB_GAPS = [];

let graph;
let files;

beforeAll(() => {
    graph = lists.projectGraph();
    files = lists.trackedFiles();
}, 180000);

describe('hand-kept lists against the nx graph', () => {
    it('tsconfig project references are what `nx sync:check` expects', () => {
        const gaps = lists.syncCheckGaps();
        if (process.env.CI) expect(gaps).toEqual(KNOWN_SYNC_CHECK_GAPS);
        else expect(gaps.filter(gap => !KNOWN_SYNC_CHECK_GAPS.includes(gap))).toEqual([]);
    }, 120000);

    it('tsconfig.base.json paths name an existing file in the project they are named after, and every lib has one', () => {
        expect(lists.tsconfigPathGaps(graph)).toEqual(KNOWN_TSCONFIG_PATH_GAPS);
    });

    it('each jest.config.js copy of the storage and db moduleNameMapper regex maps every package its project imports transitively to the tsconfig path', () => {
        expect(lists.jestMapperGaps(graph, files)).toEqual(KNOWN_JEST_MAPPER_GAPS);
    });

    it('root package.json workspaces cover every project with a package.json, and each entry matches one', () => {
        expect(lists.workspaceGaps(graph)).toEqual(KNOWN_WORKSPACE_GAPS);
    });

    it('lists every workflow that has paths or paths-ignore filters', () => {
        const filtered = files
            .filter(file => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(file))
            .filter(file => lists.workflowFilters(file).length);
        expect(filtered.sort()).toEqual(Object.keys(WORKFLOWS).sort());
    });

    it('every workflow paths filter matches a tracked file', () => {
        expect(Object.keys(WORKFLOWS).flatMap(workflow => lists.deadFilterGaps(files, workflow))).toEqual([]);
    });

    it('workflow paths filters cover every shipped file of the projects the workflow builds, transitively', () => {
        const gaps = Object.entries(WORKFLOWS).flatMap(([workflow, roots]) =>
            roots.length ? lists.workflowCoverageGaps(graph, files, workflow, roots) : []
        );
        expect(gaps).toEqual(KNOWN_WORKFLOW_FILTER_GAPS);
    });

    it('build-desktop.yml builds from a closure that reaches the libs the Electron shell and apps/cli import', () => {
        const roots = WORKFLOWS['.github/workflows/build-desktop.yml'];
        const libs = lists.closure(graph, roots).filter(name => graph.projects[name].startsWith('libs/'));
        expect(libs.length).toBeGreaterThan(5);
        expect(libs).toEqual(expect.arrayContaining(['@chatic/runtime', '@chatic/bridge-host']));
    });

    it('REVIEW.md paths globs each match a file in git ls-files', () => {
        const { items, gaps } = lists.reviewGlobGaps(files);
        expect(items.flatMap(item => item.paths).length).toBeGreaterThan(20);
        expect(gaps).toEqual(KNOWN_REVIEW_GLOB_GAPS);
    });
});

describe('hand-kept list helpers', () => {
    it('matches workflow filters the way GitHub does, dotfiles and negations included', () => {
        expect(lists.filterMatches(['apps/desktop/**'], 'apps/desktop/.env.dev')).toBe(true);
        expect(lists.filterMatches(['.github/workflows/x.yml'], '.github/workflows/x.yml')).toBe(true);
        expect(lists.filterMatches(['libs/**', '!libs/a/**'], 'libs/a/src/index.ts')).toBe(false);
        expect(lists.filterMatches(['libs/a/*'], 'libs/a/src/index.ts')).toBe(false);
        expect(lists.filterMatches([], 'docs/a.md', ['docs/**'])).toBe(false);
        expect(lists.filterMatches([], 'libs/a/src/index.ts', ['docs/**'])).toBe(true);
    });

    it('walks dependencies transitively', () => {
        const fake = { edges: { a: ['b'], b: ['c'], c: [] }, projects: {} };
        expect(lists.closure(fake, ['a'])).toEqual(['a', 'b', 'c']);
    });
});
