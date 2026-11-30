module.exports = {
    testEnvironment: '<rootDir>/../../tools/jest/jsdom-environment.js',
    transformIgnorePatterns: ['node_modules/(?!(@chatic|@lemoncloud|uuid)/)'],
    moduleNameMapper: {
        '^@chatic/config/(.*)$': '<rootDir>/../foundation/config/src/$1/index.ts',
        '^@chatic/checkout-web$': '<rootDir>/../checkout/web/src/index.ts',
        '^@chatic/(.*)$': [
            '<rootDir>/../$1/src/index.ts',
            '<rootDir>/../foundation/$1/src/index.ts',
            '<rootDir>/../core/$1/src/index.ts',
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
