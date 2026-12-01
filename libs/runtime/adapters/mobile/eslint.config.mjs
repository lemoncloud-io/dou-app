import baseConfig from '../../../../eslint.config.mjs';

export default [
    ...baseConfig,
    {
        files: ['**/*.ts'],
        rules: {
            '@typescript-eslint/no-restricted-imports': [
                'error',
                {
                    paths: ['session', 'auth', 'sync', 'transport'].map(name => ({
                        name: `@chatic/${name}`,
                        message: `@chatic/${name} is for the runtime modules; an adapter fills ports and reads none of it.`,
                    })),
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
                            group: ['@chatic/runtime/engine/*'],
                            message: 'Import @chatic/runtime/engine through its barrel.',
                        },
                        ...['session', 'transport', 'sync', 'auth'].map(name => ({
                            group: [`@chatic/${name}/*`],
                            message: `Import @chatic/${name} through its barrel.`,
                        })),
                    ],
                },
            ],
        },
    },
    {
        ignores: ['**/out-tsc'],
    },
];
