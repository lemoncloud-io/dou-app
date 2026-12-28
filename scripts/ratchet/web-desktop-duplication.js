'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { ROOT, listFiles } = require('./files');

const BASELINE_FILE = path.join(ROOT, 'scripts/ratchet/web-desktop-duplication-ratchet-baseline.json');
const APPS = ['apps/web/', 'apps/desktop-web/'];
const PAIR = 'apps/web <> apps/desktop-web';
const PATTERNS = APPS.flatMap(app => ['ts', 'tsx', 'js', 'jsx'].map(ext => `${app}src/*.${ext}`));
const TEST = /(?:\.(?:test|spec|stories)\.[cm]?[jt]sx?$)|(?:(?:^|\/)__tests__\/)|(?:(?:^|\/)__mocks__\/)/;

const appOf = name => APPS.find(app => name.split(path.sep).join('/').startsWith(app)) ?? null;

const crossPairs = report =>
    (report.duplicates || []).filter(duplicate => {
        const first = appOf(duplicate.firstFile.name);
        const second = appOf(duplicate.secondFile.name);
        return first && second && first !== second;
    });

const fromReport = report => ({
    [PAIR]: crossPairs(report).reduce((lines, duplicate) => lines + duplicate.lines, 0),
});

const report = (files = listFiles(PATTERNS).filter(file => !TEST.test(file))) => {
    const output = fs.mkdtempSync(path.join(os.tmpdir(), 'jscpd-web-desktop-'));
    try {
        execFileSync(
            path.join(ROOT, 'node_modules/.bin/jscpd'),
            ['--silent', '--no-gitignore', '--reporters', 'json', '--output', output, ...files],
            { cwd: ROOT, stdio: ['ignore', 'ignore', 'pipe'], maxBuffer: 64 * 1024 * 1024 }
        );
        return JSON.parse(fs.readFileSync(path.join(output, 'jscpd-report.json'), 'utf8'));
    } finally {
        fs.rmSync(output, { recursive: true, force: true });
    }
};

const measure = () => fromReport(report());

module.exports = { BASELINE_FILE, PAIR, crossPairs, fromReport, report, measure };
