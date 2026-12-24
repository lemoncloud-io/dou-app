module.exports = {
    displayName: 'storage-web-local',
    testEnvironment: '<rootDir>/../../../tools/jest/jsdom-environment.js',
    watchman: false,
    moduleNameMapper: {
        '^@chatic/storage-compose/testing$': '<rootDir>/../compose/src/testing/index.ts',
        '^@chatic/storage-(compose|memory|web-local|vault-bridge)$': '<rootDir>/../$1/src/index.ts',
    },
    transform: {
        '^.+\\.[tj]sx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
    },
};
