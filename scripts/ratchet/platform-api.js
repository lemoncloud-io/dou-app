'use strict';

const fs = require('fs');
const path = require('path');

const { ROOT, listFiles } = require('./files');

const BASELINE_FILE = path.join(ROOT, 'scripts/ratchet/platform-api-ratchet-baseline.json');
const CODE = /\.(?:[cm]?[jt]sx?)$/;
const TEST = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:(?:^|\/)__tests__\/)|(?:(?:^|\/)__mocks__\/)/;
const PLATFORM_APIS =
    /navigator\.(?:clipboard|share|mediaDevices|vibrate|geolocation|permissions|serviceWorker)\b|window\.open\(|Notification\.requestPermission\(/g;
const BRIDGE_CLIENT = /from\s+['"]@chatic\/bridge-client(?:\/[^'"]*)?['"]/;

const inScope = file =>
    /^apps\/[^/]+\/src\/(?:.+\/)?features\//.test(file) &&
    CODE.test(file) &&
    !TEST.test(file) &&
    !file.includes('node_modules/');

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

const findPlatformAccess = (files, read) => {
    const platformCalls = [];
    const bridgeClientImports = [];
    for (const file of files.filter(inScope)) {
        const text = read(file);
        const seen = new Set();
        for (const match of text.matchAll(PLATFORM_APIS)) {
            const line = lineOf(text, match.index);
            if (seen.has(line)) continue;
            seen.add(line);
            platformCalls.push({ file, line, text: match[0].trim() });
        }
        if (BRIDGE_CLIENT.test(text)) bridgeClientImports.push({ file, text: '@chatic/bridge-client' });
    }
    return { platformCalls, bridgeClientImports };
};

const countByFile = ({ platformCalls, bridgeClientImports }) => {
    const result = {};
    for (const { file } of [...platformCalls, ...bridgeClientImports]) result[file] = (result[file] || 0) + 1;
    return result;
};

const measure = (files = listFiles(['apps'])) =>
    countByFile(findPlatformAccess(files, file => fs.readFileSync(path.join(ROOT, file), 'utf8')));

module.exports = { BASELINE_FILE, inScope, findPlatformAccess, countByFile, measure };
