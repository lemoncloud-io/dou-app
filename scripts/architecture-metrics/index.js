#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const { measureAll } = require('./metrics');
const { report: webDesktopDuplication } = require('../ratchet/web-desktop-duplication');

const ROOT = path.resolve(__dirname, '../..');

const workingTree = root => {
    const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
        cwd: root,
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    })
        .split('\0')
        .filter(Boolean);
    const files = listed.filter(file => {
        try {
            return fs.statSync(path.join(root, file)).isFile();
        } catch {
            return false;
        }
    });
    const cache = new Map();
    return {
        files,
        webDesktopDuplication,
        read(file) {
            if (!cache.has(file)) cache.set(file, fs.readFileSync(path.join(root, file), 'utf8'));
            return cache.get(file);
        },
    };
};

const describeParts = parts =>
    parts
        ? Object.entries(parts)
              .map(([key, value]) => `${key} ${value}`)
              .join(', ')
        : '';

const table = results => {
    const rows = results.map(result => [result.id, String(result.value), describeParts(result.parts), result.title]);
    const header = ['id', 'value', 'parts', 'metric'];
    const widths = header.map((cell, column) => Math.max(cell.length, ...rows.map(row => row[column].length)));
    const format = row =>
        row
            .map((cell, column) => cell.padEnd(widths[column]))
            .join('  ')
            .trimEnd();
    return [format(header), format(widths.map(width => '-'.repeat(width))), ...rows.map(format)].join('\n');
};

const findingLine = ({ file, line, text, ...rest }) =>
    [
        file && (line ? `${file}:${line}` : file),
        text,
        ...Object.entries(rest).map(([key, value]) => `${key}=${JSON.stringify(value)}`),
    ]
        .filter(Boolean)
        .join('  ');

const run = (argv, root = ROOT, out = console.log) => {
    const results = measureAll(workingTree(root));
    if (argv.includes('--json')) {
        out(JSON.stringify({ measuredAt: new Date().toISOString(), metrics: results }, null, 2));
        return results;
    }
    out(table(results));
    if (argv.includes('--details')) {
        for (const result of results) {
            out(`\n${result.id} ${result.title}`);
            for (const finding of result.findings) out(`  ${findingLine(finding)}`);
        }
    }
    out(`\n${JSON.stringify(Object.fromEntries(results.map(result => [result.id, result.value])))}`);
    return results;
};

if (require.main === module) run(process.argv.slice(2));

module.exports = { run, table, workingTree };
