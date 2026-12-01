module.exports = {
    testEnvironment: '<rootDir>/../../tools/jest/jsdom-environment.js',
    setupFiles: ['<rootDir>/jest.setup.ts'],
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud|uuid)/)'],
    moduleNameMapper: {
        '^@chatic/design-system-primitives$': '<rootDir>/../../libs/design-system/primitives/src/index.ts',
        '^@chatic/design-system-primitives/(.*)$': '<rootDir>/../../libs/design-system/primitives/src/$1',
        '^@chatic/assets$': '<rootDir>/__mocks__/assetsMock.js',
        '/utils/buildEnv$': '<rootDir>/__mocks__/buildEnvMock.js',
        '^@chatic/config/(.*)$': '<rootDir>/../../libs/foundation/config/src/$1/index.ts',
        '^@chatic/runtime/(.*)$': '<rootDir>/../../libs/runtime/core/src/$1',
        '^@chatic/runtime-react/react-utils$': '<rootDir>/../../libs/runtime/react/src/reactUtils/index.ts',
        '^@chatic/runtime-react/testing$': '<rootDir>/../../libs/runtime/react/src/testing/index.ts',
        '^@chatic/runtime-react$': '<rootDir>/../../libs/runtime/react/src/index.ts',
        '^@chatic/design-system-assets$': '<rootDir>/../../libs/design-system/assets/src/index.ts',
        '^@chatic/design-system-assets/(.*)$': '<rootDir>/../../libs/design-system/assets/src/$1/index.ts',
        '^@chatic/design-system-components$': '<rootDir>/../../libs/design-system/components/src/index.ts',
        '^@chatic/design-system-chat-core$': '<rootDir>/../../libs/design-system/chat/core/src/index.ts',
        '^@chatic/design-system-patterns-mobile/error$':
            '<rootDir>/../../libs/design-system/patterns/mobile/src/error/index.ts',
        '^@chatic/design-system-(components|patterns|chat)-mobile$':
            '<rootDir>/../../libs/design-system/$1/mobile/src/index.ts',
        '^@chatic/data-(model|api|local|repositories)$': '<rootDir>/../../libs/core/data/$1/src/index.ts',
        '^@chatic/db-(indexeddb|bridge|memory)$': '<rootDir>/../../libs/db/$1/src/index.ts',
        '^@chatic/storage-(compose|memory|web-local|web-session|vault-bridge)$':
            '<rootDir>/../../libs/storage/$1/src/index.ts',
        '^@chatic/host-web-(browser|mobile-shell)$': '<rootDir>/../../libs/host/web/$1/src/index.ts',
        '^@chatic/subscription-ui$': '<rootDir>/../../libs/subscription/ui/src/index.ts',
        '^@chatic/checkout-web$': '<rootDir>/../../libs/checkout/web/src/index.ts',
        '^@chatic/mini-app-(protocol|host)$': '<rootDir>/../../libs/mini-app/$1/src/index.ts',
        '^@chatic/bridge-(client|host)$': '<rootDir>/../../libs/bridge/$1/src/index.ts',
        '^@chatic/format/phone$': '<rootDir>/../../libs/foundation/format/src/phoneNumber.ts',
        '^@chatic/format$': '<rootDir>/../../libs/foundation/format/src/index.ts',
        '^@chatic/runtime$': '<rootDir>/../../libs/runtime/core/src/index.ts',
        '^@chatic/runtime-(web|hybrid-web|mobile|node)$': '<rootDir>/../../libs/runtime/adapters/$1/src/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../../libs/$1/src/index.ts',
            '<rootDir>/../../libs/foundation/$1/src/index.ts',
            '<rootDir>/../../libs/core/$1/src/index.ts',
        ],
        '\\.(css|less|scss)$': '<rootDir>/../../tools/jest/styleMock.js',
        '\\.(png|jpe?g|gif|svg|webp)$': '<rootDir>/../../tools/jest/fileMock.js',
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
