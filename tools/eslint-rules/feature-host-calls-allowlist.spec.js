'use strict';

const fs = require('node:fs');
const path = require('node:path');

const allowlist = require('./feature-host-calls-allowlist');

const COMMITTED_SIZE = 6;
const REPO_ROOT = path.resolve(__dirname, '..', '..');

describe('feature-host-calls allow-list', () => {
    it('only shrinks: a new entry is a reviewed change to this number', () => {
        expect(allowlist).toHaveLength(COMMITTED_SIZE);
    });

    it.each(allowlist)('$file says why', entry => {
        expect(entry.reason.trim()).not.toBe('');
        expect(entry.file).toMatch(/^apps\/[^/]+\/src\/app\/features\//);
        const stat = fs.statSync(path.join(REPO_ROOT, entry.file), { throwIfNoEntry: false });
        expect(entry.file.endsWith('/') ? stat?.isDirectory() : stat?.isFile()).toBe(true);
    });
});
