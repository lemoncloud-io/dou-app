module.exports = {
    testEnvironment: '<rootDir>/../../../../tools/jest/jsdom-environment.js',
    setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud)/)'],
    moduleNameMapper: {
        '^@chatic/design-system-primitives$': '<rootDir>/../../../../libs/design-system/primitives/src/index.ts',
        '^@chatic/design-system-primitives/(.*)$': '<rootDir>/../../../../libs/design-system/primitives/src/$1',
        '^@chatic/design-system-assets/(.*)$': '<rootDir>/../../../../libs/design-system/assets/src/$1/index.ts',
        '^@chatic/design-system-(components|patterns|chat)-mobile$':
            '<rootDir>/../../../../libs/design-system/$1/mobile/src/index.ts',
        '^@chatic/design-system-(.*)$': '<rootDir>/../../../../libs/design-system/$1/src/index.ts',
        '^@chatic/subscription-ui$': '<rootDir>/../../../../libs/subscription/ui/src/index.ts',
        '^@chatic/bridge-(client|host)$': '<rootDir>/../../../../libs/bridge/$1/src/index.ts',
        '^@chatic/runtime-react/react-utils$': '<rootDir>/../../../../libs/runtime/react/src/reactUtils/index.ts',
        '^@chatic/runtime-react$': '<rootDir>/../../../../libs/runtime/react/src/index.ts',
        '^@chatic/assets$': '<rootDir>/../../../../assets/src/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../../../../libs/$1/src/index.ts',
            '<rootDir>/../../../../libs/foundation/$1/src/index.ts',
            '<rootDir>/../../../../libs/core/$1/src/index.ts',
        ],
        '\\.(css|less|scss)$': '<rootDir>/src/__mocks__/styleMock.js',
        '\\.(png|jpe?g|gif|svg|webp)$': '<rootDir>/src/__mocks__/fileMock.js',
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
