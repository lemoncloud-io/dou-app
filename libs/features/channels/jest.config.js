module.exports = {
    displayName: 'feature-channels',
    testEnvironment: 'node',
    watchman: false,
    moduleNameMapper: {
        '^@chatic/(.*)$': ['<rootDir>/../../foundation/$1/src/index.ts', '<rootDir>/../../$1/src/index.ts'],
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
