import baseConfig from '../../../eslint.config.mjs';

export default [
    ...baseConfig,
    {
        files: ['**/*.ts'],
        rules: {},
    },
    {
        files: ['src/**/*.ts'],
        ignores: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: [
                                '@chatic/data-model/*',
                                '@chatic/data-api/*',
                                '@chatic/data-local/*',
                                '!@chatic/data-local/testing',
                                '@chatic/data-repositories/*',
                            ],
                            message:
                                'Import a data package from its barrel. Paths inside it are closed — see libs/core/data/README.md.',
                        },
                        {
                            group: ['@chatic/session/*'],
                            message: 'Import @chatic/session through its barrel. Deep paths are for test mocks only.',
                        },
                        {
                            group: ['@chatic/transport/*'],
                            message: 'Import @chatic/transport through its barrel. Deep paths are for test mocks only.',
                        },
                        {
                            group: ['@chatic/auth', '@chatic/auth/*', '@chatic/runtime'],
                            message: 'Auth sits beside this package and @chatic/runtime above it — import neither.',
                        },
                        {
                            group: ['@chatic/sync', '@chatic/sync/*'],
                            message:
                                'Inside this package, import by relative path — its own barrel would close a cycle.',
                        },
                    ],
                },
            ],
        },
    },
    {
        files: ['src/**/*.test.ts', 'src/**/*.spec.ts'],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                {
                    patterns: [
                        {
                            group: [
                                '@chatic/data-model/*',
                                '@chatic/data-api/*',
                                '@chatic/data-local/*',
                                '!@chatic/data-local/testing',
                                '@chatic/data-repositories/*',
                            ],
                            message:
                                'Import a data package from its barrel. Paths inside it are closed — see libs/core/data/README.md.',
                        },
                        {
                            group: ['@chatic/auth', '@chatic/auth/*', '@chatic/runtime'],
                            message: 'Auth sits beside this package and @chatic/runtime above it — import neither.',
                        },
                        {
                            group: ['@chatic/sync', '@chatic/sync/*'],
                            message:
                                'Inside this package, import by relative path — its own barrel would close a cycle.',
                        },
                    ],
                },
            ],
        },
    },
    {
        ignores: ['**/out-tsc'],
    },
];
