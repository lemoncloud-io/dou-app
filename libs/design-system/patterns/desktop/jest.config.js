module.exports = {
    watchman: false,
    testEnvironment: '<rootDir>/../../../../tools/jest/jsdom-environment.js',
    setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud)/)'],
    moduleNameMapper: {
        '^@chatic/design-system-components-desktop$':
            '<rootDir>/../../../../libs/design-system/components/desktop/src/index.ts',
        '^@chatic/design-system-primitives$': '<rootDir>/../../../../libs/design-system/primitives/src/index.ts',
        '^@chatic/design-system-primitives/(.*)$': '<rootDir>/../../../../libs/design-system/primitives/src/$1',
        '^@chatic/(.*)$': [
            '<rootDir>/../../../../libs/$1/src/index.ts',
            '<rootDir>/../../../../libs/foundation/$1/src/index.ts',
            '<rootDir>/../../../../libs/core/$1/src/index.ts',
        ],
    },
    transform: {
        '^.+\\.[tj]sx?$': [
            'ts-jest',
            {
                tsconfig: '<rootDir>/tsconfig.spec.json',
                astTransformers: { before: ['<rootDir>/../../../../tools/jest/import-meta-transformer.js'] },
            },
        ],
    },
};
