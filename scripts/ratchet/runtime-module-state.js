'use strict';

const fs = require('fs');
const path = require('path');

const { ROOT, listFiles } = require('./files');

const BASELINE_FILE = path.join(ROOT, 'scripts/ratchet/runtime-module-state-ratchet-baseline.json');
const SCOPE = 'libs/runtime/core/src';
const CODE = /\.(?:[cm]?[jt]sx?)$/;
const TEST = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:(?:^|\/)__tests__\/)|(?:(?:^|\/)__mocks__\/)/;
const MODULE_LET = /^(?:export\s+)?let\s[^\n]*/gm;
const HINT = [
    'Runtime core takes no new module-level state (ADR-0454, amendment of 2026-12-28).',
    'Put new state in the default RuntimeInstance or in an object the caller creates and holds,',
    'or publish it as a host port, instead of a module-level `let` in libs/runtime/core/src.',
];

const inScope = file =>
    file.startsWith(`${SCOPE}/`) && CODE.test(file) && !TEST.test(file) && !file.includes('node_modules/');

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const findModuleLets = (files, read) => {
    const hits = [];
    for (const file of files.filter(inScope)) {
        const text = read(file);
        const seen = new Set();
        for (const match of text.matchAll(MODULE_LET)) {
            const line = lineOf(text, match.index);
            if (seen.has(line)) continue;
            seen.add(line);
            hits.push({ file, line, text: match[0].trim() });
        }
    }
    return hits;
};

const measure = (files = listFiles([SCOPE])) => ({
    [SCOPE]: findModuleLets(files, file => fs.readFileSync(path.join(ROOT, file), 'utf8')).length,
});

module.exports = { BASELINE_FILE, SCOPE, HINT, inScope, findModuleLets, measure };
