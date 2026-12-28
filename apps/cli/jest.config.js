module.exports = {
    displayName: 'cli',
    testEnvironment: 'node',
    watchman: false,
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud|uuid)/)'],
    moduleNameMapper: {
        '^@chatic/config/(.*)$': '<rootDir>/../../libs/foundation/config/src/$1/index.ts',
        '^@chatic/session/(.*)$': '<rootDir>/../../libs/core/session/src/$1',
        '^@chatic/transport/(.*)$': '<rootDir>/../../libs/core/transport/src/$1',
        '^@chatic/runtime/engine/(.*)$': '<rootDir>/../../libs/runtime/core/src/engine/$1',
        '^@chatic/runtime/api/(.*)$': '<rootDir>/../../libs/runtime/core/src/api/$1',
        '^@chatic/runtime/(.*)$': '<rootDir>/../../libs/runtime/core/src/$1',
        '^@chatic/sync/(.*)$': '<rootDir>/../../libs/core/sync/src/$1',
        '^@chatic/auth/(.*)$': '<rootDir>/../../libs/core/auth/src/$1',
        '^@chatic/ports$': '<rootDir>/../../libs/contracts/ports/src/index.ts',
        '^@chatic/storage-memory$': '<rootDir>/../../libs/storage/memory/src/index.ts',
        '^@chatic/storage-file$': '<rootDir>/../../libs/storage/file/src/index.ts',
        '^@chatic/db-(memory|bridge|sqlite|sqlite-node)$': '<rootDir>/../../libs/db/$1/src/index.ts',
        '^@chatic/host-node$': '<rootDir>/../../libs/host/node/src/index.ts',
        '^@chatic/data-(model|api|local|repositories)$': '<rootDir>/../../libs/core/data/$1/src/index.ts',
        '^@chatic/storage-(compose|memory|web-local|vault-bridge)$': '<rootDir>/../../libs/storage/$1/src/index.ts',
        '^@chatic/format/phone$': '<rootDir>/../../libs/foundation/format/src/phoneNumber.ts',
        '^@chatic/push-desktop$': '<rootDir>/../../libs/push/desktop/src/index.ts',
        '^@chatic/agent-tools$': '<rootDir>/../../libs/features/agent-tools/src/index.ts',
        '^@chatic/agent-tools/testing$': '<rootDir>/../../libs/features/agent-tools/src/testing/index.ts',
        '^@chatic/runtime$': '<rootDir>/../../libs/runtime/core/src/index.ts',
        '^@chatic/runtime-(web|hybrid-web|mobile|node)$': '<rootDir>/../../libs/runtime/adapters/$1/src/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../../libs/$1/src/index.ts',
            '<rootDir>/../../libs/foundation/$1/src/index.ts',
            '<rootDir>/../../libs/core/$1/src/index.ts',
        ],
    },
    transform: {
        '^.+\\.[tj]sx?$': [
            'ts-jest',
            {
                tsconfig: '<rootDir>/tsconfig.spec.json',
                astTransformers: { before: ['<rootDir>/../../tools/jest/import-meta-transformer.js'] },
            },
        ],
    },
};

// eslint-disable-next-line @nx/enforce-module-boundaries -- deliberately broken probe
