module.exports = {
    displayName: 'agent-tools',
    testEnvironment: 'node',
    watchman: false,
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud|uuid)/)'],
    moduleNameMapper: {
        '^@chatic/config/(.*)$': '<rootDir>/../../foundation/config/src/$1/index.ts',
        '^@chatic/session/(.*)$': '<rootDir>/../../core/session/src/$1',
        '^@chatic/transport/(.*)$': '<rootDir>/../../core/transport/src/$1',
        '^@chatic/runtime/engine/(.*)$': '<rootDir>/../../runtime/core/src/engine/$1',
        '^@chatic/runtime/api/(.*)$': '<rootDir>/../../runtime/core/src/api/$1',
        '^@chatic/runtime/(.*)$': '<rootDir>/../../runtime/core/src/$1',
        '^@chatic/sync/(.*)$': '<rootDir>/../../core/sync/src/$1',
        '^@chatic/auth/(.*)$': '<rootDir>/../../core/auth/src/$1',
        '^@chatic/ports$': '<rootDir>/../../contracts/ports/src/index.ts',
        '^@chatic/storage-memory$': '<rootDir>/../../storage/memory/src/index.ts',
        '^@chatic/storage-file$': '<rootDir>/../../storage/file/src/index.ts',
        '^@chatic/db-memory$': '<rootDir>/../../db/memory/src/index.ts',
        '^@chatic/host-node$': '<rootDir>/../../host/node/src/index.ts',
        '^@chatic/data-(model|api|local|repositories)$': '<rootDir>/../../core/data/$1/src/index.ts',
        '^@chatic/storage-(compose|memory|web-local|vault-bridge)$': '<rootDir>/../../storage/$1/src/index.ts',
        '^@chatic/runtime$': '<rootDir>/../../runtime/core/src/index.ts',
        '^@chatic/runtime-(web|hybrid-web|mobile|node)$': '<rootDir>/../../runtime/adapters/$1/src/index.ts',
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
