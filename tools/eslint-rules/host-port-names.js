'use strict';

const fs = require('fs');
const path = require('path');

const SOURCE = 'libs/runtime/core/src/api/host/ports.ts';
const KIND_NAMES_A_METHOD = ['checkout'];

const readHostPortNames = (text = fs.readFileSync(path.join(__dirname, '../..', SOURCE), 'utf8')) => {
    const body = /export const HOST_PORT_NAMES = \[([\s\S]*?)\] as const/.exec(text)?.[1] ?? '';
    const names = [...body.matchAll(/'([A-Za-z]+)'/g)].map(match => match[1]);
    if (!names.length) throw new Error(`tools/eslint-rules/host-port-names.js: no HOST_PORT_NAMES found in ${SOURCE}`);
    return names;
};

const kindRulePorts = (names = readHostPortNames()) => names.filter(name => !KIND_NAMES_A_METHOD.includes(name));

module.exports = { SOURCE, KIND_NAMES_A_METHOD, readHostPortNames, kindRulePorts };
