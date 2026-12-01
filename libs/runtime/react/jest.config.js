module.exports = {
    testEnvironment: '<rootDir>/../../../tools/jest/jsdom-environment.js',
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud|uuid)/)'],
    moduleNameMapper: {
        '^@chatic/design-system-primitives$': '<rootDir>/../../design-system/primitives/src/index.ts',
        '^@chatic/design-system-primitives/(.*)$': '<rootDir>/../../design-system/primitives/src/$1',
        '^@chatic/assets$': '<rootDir>/__mocks__/assetsMock.js',
        '^@chatic/config/(.*)$': '<rootDir>/../../foundation/config/src/$1/index.ts',
        '^@chatic/session/(.*)$': '<rootDir>/../../core/session/src/$1',
        '^@chatic/transport/(.*)$': '<rootDir>/../../core/transport/src/$1',
        '^@chatic/runtime-core/(.*)$': '<rootDir>/../core/src/engine/$1',
        '^@chatic/runtime-client/(.*)$': '<rootDir>/../core/src/api/$1',
        '^@chatic/sync/(.*)$': '<rootDir>/../../core/sync/src/$1',
        '^@chatic/auth/(.*)$': '<rootDir>/../../core/auth/src/$1',
        '^@chatic/runtime/(.*)$': '<rootDir>/../core/src/$1',
        '^@chatic/runtime$': '<rootDir>/../core/src/index.ts',
        '^@chatic/ports$': '<rootDir>/../../contracts/ports/src/index.ts',
        '^@chatic/data-(model|api|local|repositories)$': '<rootDir>/../../core/data/$1/src/index.ts',
        '^@chatic/db-(indexeddb|bridge|memory)$': '<rootDir>/../../db/$1/src/index.ts',
        '^@chatic/storage-(compose|memory|web-local|web-session|vault-bridge)$':
            '<rootDir>/../../storage/$1/src/index.ts',
        '^@chatic/host-web-browser$': '<rootDir>/../../host/web/browser/src/index.ts',
        '^@chatic/mini-app-(protocol|host)$': '<rootDir>/../../mini-app/$1/src/index.ts',
        '^@chatic/bridge-(client|host)$': '<rootDir>/../../bridge/$1/src/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../../$1/src/index.ts',
            '<rootDir>/../../foundation/$1/src/index.ts',
            '<rootDir>/../../core/$1/src/index.ts',
        ],
        '\\.(css|less|scss)$': '<rootDir>/../../../tools/jest/styleMock.js',
        '\\.(png|jpe?g|gif|svg|webp)$': '<rootDir>/../../../tools/jest/fileMock.js',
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
