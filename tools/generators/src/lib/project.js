'use strict';

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const { updateJson, workspaceRoot } = require('@nx/devkit');

const { createFile } = require('./edit');

const json = value => `${JSON.stringify(value, null, 4)}\n`;

const upToRoot = root =>
    root
        .split('/')
        .map(() => '..')
        .join('/');

const writeLibraryProject = (
    tree,
    {
        root,
        packageName,
        tags,
        references = [],
        testEnvironment = 'node',
        jestNames = [],
        jestMapper = null,
        libTypes = [],
        lib = ['es2022'],
    }
) => {
    const up = upToRoot(root);
    const displayName = packageName.replace(/^@chatic\//, '');
    createFile(
        tree,
        `${root}/package.json`,
        json({
            name: packageName,
            version: '0.0.1',
            private: true,
            main: './src/index.ts',
            types: './src/index.ts',
            exports: { '.': { types: './src/index.ts', import: './src/index.ts', default: './src/index.ts' } },
        })
    );
    createFile(
        tree,
        `${root}/project.json`,
        json({
            name: packageName,
            $schema: `${up}/node_modules/nx/schemas/project-schema.json`,
            sourceRoot: `${root}/src`,
            projectType: 'library',
            tags,
            targets: {},
        })
    );
    createFile(
        tree,
        `${root}/tsconfig.json`,
        json({
            files: [],
            include: [],
            references: [{ path: './tsconfig.lib.json' }, { path: './tsconfig.spec.json' }],
            extends: `${up}/tsconfig.base.json`,
        })
    );
    createFile(
        tree,
        `${root}/tsconfig.lib.json`,
        json({
            extends: `${up}/tsconfig.base.json`,
            compilerOptions: {
                outDir: 'dist',
                lib,
                types: libTypes,
                rootDir: 'src',
                tsBuildInfoFile: 'dist/tsconfig.lib.tsbuildinfo',
            },
            exclude: ['out-tsc', 'dist', 'src/**/*.spec.ts', 'src/**/*.test.ts', 'eslint.config.mjs'],
            include: ['src/**/*.ts'],
            references: references.map(reference => ({ path: `${up}/${reference}/tsconfig.lib.json` })),
        })
    );
    createFile(
        tree,
        `${root}/tsconfig.spec.json`,
        json({
            extends: './tsconfig.json',
            compilerOptions: {
                outDir: `${up}/dist/out-tsc/${displayName}-spec`,
                lib,
                types: ['jest', 'node'],
                esModuleInterop: true,
            },
            include: ['src/**/*.ts', 'src/**/*.d.ts'],
            references: [{ path: './tsconfig.lib.json' }],
        })
    );
    const mappers =
        jestMapper ??
        jestNames
            .map(({ name, file }) => `        '^${name.replace(/\//g, '\\/')}$': '<rootDir>/${up}/${file}',\n`)
            .join('');
    createFile(
        tree,
        `${root}/jest.config.js`,
        `module.exports = {
    displayName: '${displayName}',
    testEnvironment: '${testEnvironment}',
    watchman: false,
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud|uuid)/)'],
    moduleNameMapper: {
${mappers}    },
    transform: {
        '^.+\\\\.[tj]sx?$': [
            'ts-jest',
            {
                tsconfig: '<rootDir>/tsconfig.spec.json',
                astTransformers: { before: ['<rootDir>/${up}/tools/jest/import-meta-transformer.js'] },
            },
        ],
    },
};
`
    );
    createFile(
        tree,
        `${root}/eslint.config.mjs`,
        `import baseConfig from '${up}/eslint.config.mjs';

export default [
    ...baseConfig,
    {
        ignores: ['**/out-tsc'],
    },
];
`
    );
    updateJson(tree, 'tsconfig.base.json', config => {
        config.compilerOptions.paths[packageName] = [`${root}/src/index.ts`];
        return config;
    });
};

const linkPackage = (packageName, root) => () => {
    const link = path.join(workspaceRoot, 'node_modules', packageName);
    if (fs.existsSync(link)) return;
    fs.mkdirSync(path.dirname(link), { recursive: true });
    fs.symlinkSync(path.relative(path.dirname(link), path.join(workspaceRoot, root)), link);
};

const syncWorkspace = () =>
    execSync('npx nx sync', { cwd: workspaceRoot, stdio: 'inherit', env: { ...process.env, NX_DAEMON: 'false' } });

const afterGenerate =
    (...steps) =>
    () => {
        for (const step of steps) step();
    };

const TAG_AXES = ['layer', 'platform', 'formfactor'];

const tagsOf = ({ layer, platform, formfactor }) => {
    const tags = [`layer:${layer}`, `platform:${platform}`, `formfactor:${formfactor}`];
    for (const [index, axis] of TAG_AXES.entries()) {
        if (!tags[index] || tags[index].endsWith(':undefined')) throw new Error(`@chatic/tools: no ${axis} tag`);
    }
    return tags;
};

module.exports = { afterGenerate, json, linkPackage, syncWorkspace, tagsOf, writeLibraryProject };
