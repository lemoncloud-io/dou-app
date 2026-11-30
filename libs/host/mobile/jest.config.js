module.exports = {
    testEnvironment: 'node',
    watchman: false,
    moduleNameMapper: {
        '^@chatic/ports$': '<rootDir>/../../contracts/ports/src/index.ts',
        '^@chatic/storage-(compose|memory|web-local|web-session|vault-bridge)$':
            '<rootDir>/../../storage/$1/src/index.ts',
        '^@chatic/bridge-(client|host)$': '<rootDir>/../../bridge/$1/src/index.ts',
        '^@chatic/format$': '<rootDir>/../../foundation/format/src/index.ts',
        '^@chatic/mini-app-protocol$': '<rootDir>/../../mini-app/protocol/src/index.ts',
        '^@chatic/host-web-browser$': '<rootDir>/../web/browser/src/index.ts',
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
