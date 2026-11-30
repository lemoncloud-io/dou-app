module.exports = {
    displayName: 'db-sqlite',
    testEnvironment: 'node',
    watchman: false,
    moduleNameMapper: {
        '^@chatic/bridge-messages/testing$': '<rootDir>/../../foundation/bridge-messages/src/testing/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../../$1/src/index.ts',
            '<rootDir>/../../foundation/$1/src/index.ts',
            '<rootDir>/../../core/$1/src/index.ts',
        ],
    },
    transform: {
        '^.+\\.[tj]sx?$': [
            'ts-jest',
            {
                tsconfig: '<rootDir>/tsconfig.spec.json',
                astTransformers: { before: ['<rootDir>/../../../tools/jest/import-meta-transformer.js'] },
            },
        ],
    },
};
