#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const home = process.env.HOME;
const args = process.argv.slice(2);
appendFileSync(join(home, 'claude-calls.log'), `${JSON.stringify(args)}\n`);
if (args[0] === '--version') {
    process.stdout.write('0.0.0 (stub)\n');
    process.exit(0);
}
const file = join(home, '.claude.json');
const config = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
config.mcpServers = config.mcpServers ?? {};
if (args[0] === 'mcp' && args[1] === 'add') {
    const at = args.indexOf('--');
    config.mcpServers[args[at - 1]] = { type: 'stdio', command: args[at + 1], args: args.slice(at + 2) };
} else if (args[0] === 'mcp' && args[1] === 'remove') {
    delete config.mcpServers[args[args.length - 1]];
} else {
    process.exit(2);
}
writeFileSync(file, JSON.stringify(config, null, 2));
