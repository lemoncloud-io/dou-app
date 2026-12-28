const { measureAll } = require('../architecture-metrics/metrics');
const { table } = require('../architecture-metrics');

const repoOf = contents => ({
    files: Object.keys(contents),
    read: file => contents[file],
});

const valueOf = (contents, id) => measureAll(repoOf(contents)).find(result => result.id === id);

const project = (name, tags) => JSON.stringify({ name, tags });

describe('architecture-metrics', () => {
    it('counts boundary disables with and without test files, in code only', () => {
        const disable = '// eslint-disable-next-line @nx/enforce-module-boundaries -- reason\nimport x from "y";\n';
        const a1 = valueOf(
            {
                'apps/mobile/src/a.ts': disable + disable,
                'libs/runtime/react/src/b.test.ts': disable,
                'libs/runtime/core/docs/layers/README.md': disable,
                'tools/c.ts': disable,
            },
            'A1'
        );
        expect(a1.parts).toEqual({ withTests: 3, withoutTests: 2 });
        expect(a1.value).toBe(2);
    });

    it('lists layer tags in use that no depConstraint names', () => {
        const a2 = valueOf(
            {
                'eslint.config.mjs': "const c = [{ sourceTag: 'layer:runtime' }, { sourceTag: 'layer:adapter' }];",
                'libs/a/project.json': project('@chatic/a', ['layer:runtime', 'platform:any']),
                'libs/b/project.json': project('@chatic/b', ['layer:ui']),
                'apps/web/project.json': project('web', ['layer:app']),
            },
            'A2'
        );
        expect(a2.findings.map(finding => finding.text)).toEqual(['layer:app', 'layer:ui']);
    });

    it('counts platform calls once per line and bridge-client imports in feature code only', () => {
        const a3 = valueOf(
            {
                'apps/web/src/app/features/x/Share.tsx':
                    "if (typeof navigator.share === 'function') void navigator.share({ url });\nwindow.open(url);\n",
                'apps/web/src/app/features/x/useBridge.ts': "import { bridge } from '@chatic/bridge-client';\n",
                'apps/web/src/app/features/x/useBridge.test.ts': "import { bridge } from '@chatic/bridge-client';\n",
                'apps/web/src/app/shell/Copy.tsx': 'navigator.clipboard.writeText(x);\n',
            },
            'A3'
        );
        expect(a3.parts).toEqual({ platformCalls: 2, bridgeClientImports: 1 });
    });

    it('counts lines copied between the two web apps, not inside one of them', () => {
        const side = (name, start) => ({ name, start, end: start + 9 });
        const repo = repoOf({});
        repo.webDesktopDuplication = () => ({
            duplicates: [
                {
                    firstFile: side('apps/web/src/a.ts', 1),
                    secondFile: side('apps/desktop-web/src/b.ts', 4),
                    lines: 10,
                },
                { firstFile: side('apps/web/src/a.ts', 20), secondFile: side('apps/web/src/c.ts', 1), lines: 30 },
            ],
        });
        const a10 = measureAll(repo).find(result => result.id === 'A10');
        expect(a10.parts).toEqual({ clones: 1, lines: 10 });
        expect(valueOf({}, 'A10').value).toBe(0);
    });

    it('flags external and implementation imports in the ports, not contract or core ones', () => {
        const a4 = valueOf(
            {
                'libs/contracts/ports/src/a.ts': [
                    "import type { Purchase } from 'react-native-iap';",
                    "import type { DbPort } from '@chatic/data-local';",
                    "import type { Adapter } from '@chatic/runtime-adapter-web';",
                    "import { x } from './x';",
                ].join('\n'),
                'libs/core/data/local/package.json': project('@chatic/data-local', ['layer:core-lib', 'platform:any']),
                'libs/runtime/adapters/web/package.json': project('@chatic/runtime-adapter-web', [
                    'layer:adapter',
                    'platform:web',
                ]),
            },
            'A4'
        );
        expect(a4.findings.map(finding => finding.text)).toEqual(['react-native-iap', '@chatic/runtime-adapter-web']);
    });

    it('counts runtime ports whose family holds a contract test', () => {
        const a5 = valueOf(
            {
                'libs/contracts/ports/src/runtime.ts':
                    'export interface RuntimePorts {\n    storage: S;\n    db: D;\n}\n',
                'libs/db/sqlite/src/chatMediaIndex.contract.test.ts': '',
                'libs/storage/memory/src/cacheContract.test.ts': '',
                'libs/storage/memory/src/memory.test.ts': '',
            },
            'A5'
        );
        expect(a5.parts).toEqual({ covered: 1, ports: 2 });
    });

    it('lists feature folders both web apps have', () => {
        const a6 = valueOf(
            {
                'apps/web/src/app/features/auth/a.ts': '',
                'apps/web/src/app/features/home/a.ts': '',
                'apps/desktop-web/src/app/features/auth/a.ts': '',
                'apps/desktop-web/src/app/features/chat/a.ts': '',
            },
            'A6'
        );
        expect(a6.findings.map(finding => finding.text)).toEqual(['auth']);
    });

    it('counts a hand-kept list as checked only when a test outside it reads it', () => {
        const workflow = 'on:\n  push:\n    paths:\n      - apps/desktop/**\n';
        const contents = {
            '.github/workflows/build.yml': `${workflow}# build.yml\n`,
            '.github/workflows/other.yml': workflow,
            'scripts/__tests__/build-workflow.test.js': "read('.github/workflows/build.yml'); expect(paths)",
            'REVIEW.md': '- paths: `apps/**`, `libs/gone/**`\n',
            'apps/web/a.ts': '',
            'libs/a/jest.config.js': "moduleNameMapper: { '^@chatic/storage-(compose|memory)$': 'x' }",
            'libs/b/jest.config.js': "moduleNameMapper: { '^@chatic/storage-(compose|memory)$': 'x' }",
            'tsconfig.base.json': '{}',
            '.github/workflows/verify.yml': 'run: npx nx sync:check',
        };
        const a7 = valueOf(contents, 'A7');
        const byText = Object.fromEntries(a7.findings.map(finding => [finding.text, finding]));
        expect(byText['path filters in .github/workflows/build.yml'].checked).toBe(true);
        expect(byText['path filters in .github/workflows/other.yml'].checked).toBe(false);
        expect(byText['paths globs in REVIEW.md'].deadGlobs).toEqual(['libs/gone/**']);
        expect(byText['storage package regex in jest moduleNameMapper']).toMatchObject({ checked: false, copies: 2 });
        expect(byText['tsconfig project references against the nx graph'].checked).toBe(true);
        expect(a7.value).toBe(3);
    });

    it('reports retired roots and unknown packages in docs, but not history, prefixes, ADRs or tools packages', () => {
        const a8 = valueOf(
            {
                'libs/core/data/package.json': project('@chatic/data', []),
                'tools/generators/package.json': JSON.stringify({ name: '@chatic/tools' }),
                'tools/generators/README.md': 'Run `nx g @chatic/tools:port`.',
                'libs/core/data/README.md': [
                    'Read `libs/data/src` and `@chatic/bridges`.',
                    'It was `libs/web-ui-kit` until the split.',
                    'Every `@chatic/data-*` package and `@chatic/bridge-` prefix.',
                    'Import `@chatic/data` from `libs/core/data`.',
                    '| `sync-cursor-retired` | `libs/data` |',
                ].join('\n'),
                'docs/adr/0001-x.md': '`libs/data`',
                'CHANGELOG.md': '`libs/data`',
            },
            'A8'
        );
        expect(a8.findings.map(finding => `${finding.line} ${finding.text}`)).toEqual([
            '1 libs/data',
            '1 @chatic/bridges',
            '5 libs/data',
        ]);
    });

    it('counts module-level let in runtime core source, not tests', () => {
        const a9 = valueOf(
            {
                'libs/runtime/core/src/a.ts': 'let a = 1;\nexport let b = 2;\nfunction f() {\n    let c = 3;\n}\n',
                'libs/runtime/core/src/a.test.ts': 'let d = 4;\n',
            },
            'A9'
        );
        expect(a9.value).toBe(2);
    });

    it('prints a table row per metric', () => {
        const printed = table(measureAll(repoOf({})));
        expect(printed.split('\n')).toHaveLength(2 + 10);
    });
});
