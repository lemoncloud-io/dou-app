'use strict';

const CHECKS = [
    { name: 'doc links', cmd: ['node', 'scripts/check-doc-links.js'] },
    { name: 'doc language', cmd: ['node', 'scripts/check-doc-korean.js'] },
    { name: 'code comment language', cmd: ['node', 'scripts/check-code-korean.js'] },
    { name: 'internal paths', cmd: ['node', 'scripts/check-internal-paths.js'] },
    { name: 'instruction size', cmd: ['node', 'scripts/check-instructions-size.js'] },
    { name: 'env files', cmd: ['node', 'scripts/check-env.js'] },
    { name: 'desktop bridge contract', cmd: ['node', 'apps/desktop-studio/scripts/check-bridge-contract.mjs'] },
    {
        name: 'desktop bridge contract tests',
        cmd: ['node', '--test', 'apps/desktop-studio/scripts/check-bridge-contract.test.mjs'],
    },
    {
        name: 'script tests',
        cmd: ['npx', 'jest', '--config', 'scripts/jest.config.js', '--no-watchman'],
        capWorkers: true,
    },
];

const BASELINE_DIRECTION = 'baselines only go down';

const RATCHETS = [
    { kind: 'source', name: 'comments · escape hatches · useEffect', lowers: 'source' },
    { kind: 'knip', name: 'unused code (knip)' },
    { kind: 'jscpd', name: 'copy-paste (jscpd)' },
    { kind: 'testTypecheck', name: 'test files outside every typecheck', lowers: 'test-typecheck' },
    { kind: 'boundaryDisable', name: 'module boundary eslint-disable lines', lowers: 'boundary-disable' },
    { kind: 'platformApi', name: 'platform API calls in app feature code', lowers: 'platform-api' },
    {
        kind: 'webDesktopDuplication',
        name: 'web ↔ desktop-web copy-paste (jscpd)',
        lowers: 'web-desktop-duplication',
    },
    { kind: 'runtimeModuleState', name: 'module-level let in runtime core', lowers: 'runtime-module-state' },
];

module.exports = { CHECKS, BASELINE_DIRECTION, RATCHETS };
