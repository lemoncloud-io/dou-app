module.exports = {
    watchman: false,
    roots: ['<rootDir>/src'],
    testEnvironment: '<rootDir>/../../../tools/jest/jsdom-environment.js',
    transform: {
        '^.+\\.[tj]sx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
    },
};
