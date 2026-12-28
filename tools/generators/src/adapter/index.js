'use strict';

const { formatFiles } = require('@nx/devkit');

const { createFile } = require('../lib/edit');
const { camel, kebab, requireName } = require('../lib/names');
const { afterGenerate, linkPackage, syncWorkspace, tagsOf, writeLibraryProject } = require('../lib/project');

const HOST_JEST_MAPPER = `        '^@chatic/config/(.*)$': '<rootDir>/../../foundation/config/src/$1/index.ts',
        '^@chatic/session/(.*)$': '<rootDir>/../../core/session/src/$1',
        '^@chatic/transport/(.*)$': '<rootDir>/../../core/transport/src/$1',
        '^@chatic/runtime/(.*)$': '<rootDir>/../../runtime/core/src/$1',
        '^@chatic/sync/(.*)$': '<rootDir>/../../core/sync/src/$1',
        '^@chatic/auth/(.*)$': '<rootDir>/../../core/auth/src/$1',
        '^@chatic/ports$': '<rootDir>/../../contracts/ports/src/index.ts',
        '^@chatic/data-(model|api|local|repositories)$': '<rootDir>/../../core/data/$1/src/index.ts',
        '^@chatic/storage-(compose|memory|web-local|vault-bridge)$': '<rootDir>/../../storage/$1/src/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../../$1/src/index.ts',
            '<rootDir>/../../foundation/$1/src/index.ts',
            '<rootDir>/../../core/$1/src/index.ts',
        ],
`;

const FAMILIES = {
    storage: {
        folder: 'libs/storage',
        prefix: 'storage',
        references: ['libs/contracts/ports'],
        jestNames: [
            { name: '@chatic/ports', file: 'libs/contracts/ports/src/index.ts' },
            { name: '@chatic/storage-compose/testing', file: 'libs/storage/compose/src/testing/index.ts' },
        ],
        source: id => `import type { KeyValueStore } from '@chatic/ports';

export const ${id}Store = (): KeyValueStore => {
    const values = new Map<string, string>();
    return {
        get: key => values.get(key) ?? null,
        set: (key, value) => {
            values.set(key, value);
        },
        remove: key => {
            values.delete(key);
        },
        clear: () => values.clear(),
        keys: () => [...values.keys()],
    };
};
`,
        sourceFile: id => `${id}Store`,
        test: (
            id,
            packageName
        ) => `import { KEY_VALUE_STORE_CONTRACT_CASES, runKeyValueStoreContractCase } from '@chatic/storage-compose/testing';

import { ${id}Store } from './${id}Store';

describe('${packageName} meets the key-value store contract', () => {
    it.each(KEY_VALUE_STORE_CONTRACT_CASES)('$name', contractCase => {
        const { expected, actual } = runKeyValueStoreContractCase(${id}Store(), contractCase);
        expect(actual).toEqual(expected);
    });
});
`,
    },
    host: {
        folder: 'libs/host',
        prefix: 'host',
        references: ['libs/contracts/ports', 'libs/runtime/core'],
        jestMapper: HOST_JEST_MAPPER,
        source: id => `import type { HostPorts } from '@chatic/ports';

export const ${id}HostPorts = (base: HostPorts): HostPorts => ({ ...base });
`,
        sourceFile: id => `${id}HostPorts`,
        test: (id, packageName) => `import { browserHostPorts, runHostPortsContract } from '@chatic/runtime/testing';

import { ${id}HostPorts } from './${id}HostPorts';

describe('${packageName} meets the host ports contract', () => {
    it('publishes every port with a known kind and no undefined member', () => {
        const { expected, actual } = runHostPortsContract(${id}HostPorts(browserHostPorts()));
        expect(actual).toEqual(expected);
    });
});
`,
    },
};

const PLAIN_FAMILIES = { checkout: 'libs/checkout', push: 'libs/push', runtime: 'libs/runtime/adapters' };

module.exports = async function adapterGenerator(tree, options) {
    const name = kebab(requireName(options.name, 'name'));
    const id = camel(name);
    const family = FAMILIES[options.family];
    const plain = PLAIN_FAMILIES[options.family];
    if (!family && !plain) {
        throw new Error(
            `@chatic/tools: family must be one of ${[...Object.keys(FAMILIES), ...Object.keys(PLAIN_FAMILIES)].join(', ')}; ` +
                'a db engine implements DbPort over a driver, so start from libs/db/memory (see libs/db/README.md)'
        );
    }
    const folder = family ? family.folder : plain;
    const prefix = family ? family.prefix : options.family;
    const root = `${folder}/${name}`;
    const packageName = `@chatic/${prefix}-${name}`;
    if (tree.exists(`${root}/project.json`)) throw new Error(`@chatic/tools: ${root} already exists`);

    writeLibraryProject(tree, {
        root,
        packageName,
        tags: tagsOf({ layer: options.layer ?? 'adapter', platform: options.platform, formfactor: 'any' }),
        references: family ? family.references : [],
        jestNames: family?.jestNames ?? [],
        jestMapper: family?.jestMapper ?? null,
        libTypes: options.platform === 'node' ? ['node'] : [],
        lib: options.platform === 'web' ? ['es2022', 'dom'] : ['es2022'],
    });

    const sourceFile = family ? family.sourceFile(id) : id;
    createFile(
        tree,
        `${root}/src/${sourceFile}.ts`,
        family ? family.source(id) : `export const ${id}Name = '${packageName}';\n`
    );
    createFile(tree, `${root}/src/index.ts`, `export * from './${sourceFile}';\n`);
    createFile(
        tree,
        `${root}/src/${sourceFile}${family ? '.contract' : ''}.test.ts`,
        family
            ? family.test(id, packageName)
            : `import { ${id}Name } from './${sourceFile}';

describe('${packageName}', () => {
    it('names its package', () => {
        expect(${id}Name).toBe('${packageName}');
    });
});
`
    );
    createFile(
        tree,
        `${root}/README.md`,
        `# ${packageName}

**One line: what this package implements, for which platform.** It is a member of the
[\`${folder.replace(/^libs\//, '')}\`](../README.md) family; add it to that README's table.

Tags: \`layer:${options.layer ?? 'adapter'}\` · \`platform:${options.platform}\` · \`formfactor:any\`.
`
    );

    if (!options.skipFormat) await formatFiles(tree);
    return afterGenerate(linkPackage(packageName, root), ...(options.skipSync ? [] : [syncWorkspace]));
};
