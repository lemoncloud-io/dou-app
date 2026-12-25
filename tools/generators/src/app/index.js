'use strict';

const path = require('path');

const { formatFiles, workspaceRoot } = require('@nx/devkit');

const { createFile, read } = require('../lib/edit');
const { camel, kebab, pascal, requireName } = require('../lib/names');
const { afterGenerate, json, syncWorkspace, tagsOf } = require('../lib/project');

const MAPPER_SOURCE = 'apps/cli/jest.config.js';

const REFERENCES = [
    'libs/contracts/ports',
    'libs/foundation/config',
    'libs/host/node',
    'libs/runtime/adapters/node',
    'libs/runtime/core',
    'libs/storage/memory',
];

const jestMapperOf = tree => {
    const match = read(tree, MAPPER_SOURCE).match(/moduleNameMapper: \{\n([\s\S]*?)\n {4}\},\n/);
    if (!match) throw new Error(`@chatic/tools: no moduleNameMapper in ${MAPPER_SOURCE}`);
    return `${match[1]}\n`;
};

const backendKeys = () => require(path.join(workspaceRoot, 'scripts/env-keys.js')).BACKEND_KEYS;

module.exports = async function appGenerator(tree, options) {
    const name = kebab(requireName(options.name, 'name'));
    const id = camel(name);
    const Name = pascal(name);
    const root = `apps/${name}`;
    if (tree.exists(`${root}/project.json`)) throw new Error(`@chatic/tools: ${root} already exists`);
    const ENV = `${id.replace(/([A-Z])/g, '_$1').toUpperCase()}_ENV_KEYS`;

    createFile(tree, `${root}/package.json`, json({ name: `@chatic/${name}`, version: '0.0.1', private: true }));
    createFile(
        tree,
        `${root}/project.json`,
        json({
            name,
            $schema: '../../node_modules/nx/schemas/project-schema.json',
            sourceRoot: `${root}/src`,
            projectType: 'application',
            tags: tagsOf({ layer: 'app', platform: 'node', formfactor: 'any' }),
            targets: {},
        })
    );
    createFile(
        tree,
        `${root}/tsconfig.json`,
        json({
            files: [],
            include: [],
            references: [{ path: './tsconfig.app.json' }, { path: './tsconfig.spec.json' }],
            extends: '../../tsconfig.base.json',
        })
    );
    createFile(
        tree,
        `${root}/tsconfig.app.json`,
        json({
            extends: '../../tsconfig.base.json',
            compilerOptions: {
                outDir: `../../dist/out-tsc/${name}`,
                tsBuildInfoFile: `../../dist/out-tsc/${name}/tsconfig.app.tsbuildinfo`,
                lib: ['es2022'],
                types: ['node'],
                rootDir: '../..',
            },
            exclude: ['out-tsc', 'dist', 'src/**/*.spec.ts', 'src/**/*.test.ts'],
            include: ['src/**/*.ts'],
            references: REFERENCES.map(reference => ({ path: `../../${reference}/tsconfig.lib.json` })),
        })
    );
    createFile(
        tree,
        `${root}/tsconfig.spec.json`,
        json({
            extends: './tsconfig.json',
            compilerOptions: { outDir: `../../dist/out-tsc/${name}-spec`, lib: ['es2022'], types: ['jest', 'node'] },
            include: ['src/**/*.ts', 'src/**/*.d.ts'],
            references: [{ path: './tsconfig.app.json' }],
        })
    );
    createFile(
        tree,
        `${root}/jest.config.js`,
        `module.exports = {
    displayName: '${name}',
    testEnvironment: 'node',
    watchman: false,
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud|uuid)/)'],
    moduleNameMapper: {
${jestMapperOf(tree)}    },
    transform: {
        '^.+\\\\.[tj]sx?$': [
            'ts-jest',
            {
                tsconfig: '<rootDir>/tsconfig.spec.json',
                astTransformers: { before: ['<rootDir>/../../tools/jest/import-meta-transformer.js'] },
            },
        ],
    },
};
`
    );
    createFile(
        tree,
        `${root}/eslint.config.mjs`,
        `import baseConfig from '../../eslint.config.mjs';

export default [
    ...baseConfig,
    {
        ignores: ['**/out-tsc'],
    },
];
`
    );
    createFile(
        tree,
        `${root}/src/config/env.ts`,
        `import { createWebEnvAdapter } from '@chatic/config';

export const ${ENV} = [
${backendKeys()
    .map(key => `    '${key}',`)
    .join('\n')}
] as const;

export type ${Name}EnvKey = (typeof ${ENV})[number];

export type ${Name}Env = Readonly<Record<string, string | undefined>>;

export const ${id}EnvAdapter = (values: ${Name}Env) =>
    createWebEnvAdapter(key => ((${ENV} as readonly string[]).includes(key) ? values[key] : undefined));
`
    );
    createFile(
        tree,
        `${root}/src/config/runtime.ts`,
        `import {
    authNode,
    cacheMemory,
    defineRuntime,
    foregroundNode,
    headlessModules,
    hostNode,
    nodeHostFacts,
    startRuntime,
    storageMemory,
    transportNode,
} from '@chatic/runtime-node';

import { ${id}EnvAdapter } from './env';
import type { ${Name}Env } from './env';

export const USER_AGENT = '${name}/0.0.1';

export interface ${Name}RuntimeOptions {
    readonly env: ${Name}Env;
    readonly writeLine: (line: string) => void;
}

export const declare${Name}Runtime = ({ env, writeLine }: ${Name}RuntimeOptions) =>
    defineRuntime({
        name: '${name}',
        facts: nodeHostFacts({ userAgent: USER_AGENT }),
        modules: headlessModules(),
        ports: {
            storage: { default: storageMemory },
            transport: { default: transportNode() },
            auth: { default: authNode() },
            db: { default: cacheMemory },
            foreground: { default: foregroundNode },
        },
        host: hostNode({ writeLine }),
        config: { env: ${id}EnvAdapter(env) },
    });

export const start${Name}Runtime = (options: ${Name}RuntimeOptions) => startRuntime(declare${Name}Runtime(options));
`
    );
    createFile(
        tree,
        `${root}/src/config/runtime.test.ts`,
        `import { startRuntime } from '@chatic/runtime-node';

import { ${ENV} } from './env';
import { declare${Name}Runtime } from './runtime';

describe('${name} runtime', () => {
    it('starts the headless modules on the Node adapters', async () => {
        const ports: string[] = [];
        const started = await startRuntime(declare${Name}Runtime({ env: { VITE_ENV: 'dev' }, writeLine: () => undefined }), {
            log: line => ports.push(line),
            publishHost: () => undefined,
        });

        expect(started.modules).toEqual(['session', 'http', 'sockets', 'sync']);
        expect(ports).toEqual(expect.arrayContaining(['storage → storage.memory (default)']));
    });

    it('reads only the backend keys', () => {
        expect(${ENV}).toContain('VITE_ENV');
    });
});
`
    );
    createFile(
        tree,
        `${root}/src/main.ts`,
        `import { start${Name}Runtime } from './config/runtime';

void start${Name}Runtime({ env: process.env, writeLine: line => process.stdout.write(\`\${line}\\n\`) });
`
    );
    createFile(
        tree,
        `${root}/README.md`,
        `# ${name}

**One line: what ${name} is for.**

- \`src/config/runtime.ts\` declares the runtime: modules, the adapter behind each port, the host.
- \`src/config/env.ts\` lists the env keys the app reads. A key that names a backend is one of
  \`scripts/env-keys.js\`'s \`BACKEND_KEYS\`; register the app in that file's \`APPS\` when it ships env files.
- Where new code goes: [placement](../../docs/architecture/placement.md).
`
    );

    if (!options.skipFormat) await formatFiles(tree);
    return options.skipSync ? undefined : afterGenerate(syncWorkspace);
};
