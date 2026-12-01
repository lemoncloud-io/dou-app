'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SKIP = new Set(['node_modules', 'dist', 'out-tsc', 'coverage', '.vite']);

const fromRootDir = (file, target) => `<rootDir>/${path.relative(path.dirname(file), target)}`;
const environmentOf = file => fromRootDir(file, 'tools/jest/jsdom-environment.js');
const transformerOf = file => fromRootDir(file, 'tools/jest/import-meta-transformer.js');

const configsUnder = dir =>
    fs.readdirSync(path.join(REPO_ROOT, dir), { withFileTypes: true }).flatMap(entry => {
        if (!entry.isDirectory() || SKIP.has(entry.name) || entry.name.startsWith('.')) return [];
        const project = path.join(dir, entry.name);
        const file = path.join(project, 'jest.config.js');
        if (fs.existsSync(path.join(REPO_ROOT, file))) return [file];
        return configsUnder(project);
    });

const jestConfigs = ['apps', 'libs'].flatMap(configsUnder);

const WITHOUT_TRANSFORMER_YET = new Set([
    'libs/checkout/store/jest.config.js',
    'libs/design-system/assets/jest.config.js',
    'libs/design-system/components/jest.config.js',
    'libs/host/mobile/jest.config.js',
    'libs/host/web/browser/jest.config.js',
    'libs/host/web/desktop-shell/jest.config.js',
    'libs/host/web/mobile-shell/jest.config.js',
    'libs/mini-app/host/jest.config.js',
    'libs/mini-app/protocol/jest.config.js',
    'libs/push/desktop/jest.config.js',
    'libs/push/mobile/jest.config.js',
    'libs/sign-in/mobile/jest.config.js',
    'libs/storage/compose/jest.config.js',
    'libs/storage/file/jest.config.js',
    'libs/storage/memory/jest.config.js',
    'libs/storage/safe-storage/jest.config.js',
    'libs/storage/vault-bridge/jest.config.js',
    'libs/storage/web-local/jest.config.js',
    'libs/storage/web-session/jest.config.js',
]);

const tsJestOptions = config =>
    Object.values(config.transform ?? {})
        .filter(entry => (Array.isArray(entry) ? entry[0] : entry) === 'ts-jest')
        .map(entry => (Array.isArray(entry) ? (entry[1] ?? {}) : {}));

const testFilesUnder = dir =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        if (SKIP.has(entry.name)) return [];
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return testFilesUnder(full);
        return /\.(test|spec)\.[jt]sx?$/.test(entry.name) ? [full] : [];
    });

const bareJsdomDocblocks = () =>
    jestConfigs
        .flatMap(file => testFilesUnder(path.join(REPO_ROOT, path.dirname(file))))
        .filter(file => /@jest-environment\s+(jsdom|jest-environment-jsdom)\b/.test(fs.readFileSync(file, 'utf8')))
        .map(file => path.relative(REPO_ROOT, file));

describe('every jest project in apps/ and libs/', () => {
    it('is found', () => {
        expect(jestConfigs.length).toBeGreaterThan(10);
        expect([...WITHOUT_TRANSFORMER_YET].filter(file => !jestConfigs.includes(file))).toEqual([]);
    });

    it.each(jestConfigs)('%s runs a page on the shared jsdom environment', file => {
        const config = require(path.join(REPO_ROOT, file));

        expect(config.testEnvironment).not.toBe('jsdom');
        expect(config.testEnvironment).not.toBe('jest-environment-jsdom');
        if (config.testEnvironment !== 'node') expect(config.testEnvironment).toBe(environmentOf(file));
    });

    it('has no test that opts into bare jsdom by docblock', () => {
        expect(bareJsdomDocblocks()).toEqual([]);
    });

    it.each(jestConfigs.filter(file => !WITHOUT_TRANSFORMER_YET.has(file)))(
        '%s compiles import.meta through the shared transformer',
        file => {
            const config = require(path.join(REPO_ROOT, file));

            for (const options of tsJestOptions(config)) {
                expect(options.astTransformers?.before ?? []).toContain(transformerOf(file));
            }
        }
    );
});
