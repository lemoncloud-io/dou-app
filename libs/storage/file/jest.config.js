module.exports = {
    displayName: 'storage-file',
    testEnvironment: 'node',
    watchman: false,
    moduleNameMapper: {
        '^@chatic/ports$': '<rootDir>/../../contracts/ports/src/index.ts',
        '^@chatic/storage-compose/testing$': '<rootDir>/../../storage/compose/src/testing/index.ts',
        '^@chatic/storage-(compose|memory|web-local|vault-bridge)$': '<rootDir>/../../storage/$1/src/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../../$1/src/index.ts',
            '<rootDir>/../../foundation/$1/src/index.ts',
            '<rootDir>/../../core/$1/src/index.ts',
        ],
    },
    transform: {
        '^.+\\.[tj]sx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
    },
};
