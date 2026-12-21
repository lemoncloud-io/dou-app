'use strict';

const fs = require('fs');
const path = require('path');

const { ROOT, listFiles } = require('./files');

const BASELINE_FILE = path.join(ROOT, 'scripts/ratchet/boundary-disable-ratchet-baseline.json');
const CODE = /\.(?:[cm]?[jt]sx?)$/;
const BOUNDARY_DISABLE = /eslint-disable[^\n]*@nx\/enforce-module-boundaries[^\n]*/g;

const inScope = file => /^(?:apps|libs)\//.test(file) && CODE.test(file) && !file.includes('node_modules/');

const findBoundaryDisables = (files, read) => {
    const hits = [];
    for (const file of files.filter(inScope)) {
        const text = read(file);
        for (const match of text.matchAll(BOUNDARY_DISABLE)) {
            hits.push({ file, line: text.slice(0, match.index).split('\n').length, text: match[0].trim() });
        }
    }
    return hits;
};

const countByFile = hits => {
    const result = {};
    for (const { file } of hits) result[file] = (result[file] || 0) + 1;
    return result;
};

const measure = (files = listFiles(['apps', 'libs'])) =>
    countByFile(findBoundaryDisables(files, file => fs.readFileSync(path.join(ROOT, file), 'utf8')));

module.exports = { BASELINE_FILE, findBoundaryDisables, countByFile, measure };
