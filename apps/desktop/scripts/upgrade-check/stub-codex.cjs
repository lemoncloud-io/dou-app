#!/usr/bin/env node
const { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');

const home = process.env.HOME;
const args = process.argv.slice(2);
appendFileSync(join(home, 'codex-calls.log'), `${JSON.stringify(args)}\n`);
if (args[0] === '--version') {
    process.stdout.write('codex-cli 0.0.0 (stub)\n');
    process.exit(0);
}
const dir = process.env.CODEX_HOME || join(home, '.codex');
const file = join(dir, 'config.toml');
const servers = new Map();
if (existsSync(file)) {
    for (const block of readFileSync(file, 'utf8')
        .split(/^\[mcp_servers\./m)
        .slice(1)) {
        const name = block.slice(0, block.indexOf(']'));
        const command = JSON.parse(block.match(/^command = (.*)$/m)[1]);
        const list = JSON.parse(block.match(/^args = (.*)$/m)[1]);
        servers.set(name, { command, args: list });
    }
}
const save = () => {
    mkdirSync(dir, { recursive: true });
    const text = [...servers]
        .map(
            ([name, server]) =>
                `[mcp_servers.${name}]\ncommand = ${JSON.stringify(server.command)}\nargs = ${JSON.stringify(server.args)}\n`
        )
        .join('\n');
    writeFileSync(file, text);
};
if (args[0] === 'mcp' && args[1] === 'list' && args[2] === '--json') {
    const list = [...servers].map(([name, server]) => ({
        name,
        enabled: true,
        transport: { type: 'stdio', command: server.command, args: server.args, env: null, cwd: null },
    }));
    process.stdout.write(JSON.stringify(list, null, 2));
} else if (args[0] === 'mcp' && args[1] === 'add') {
    const at = args.indexOf('--');
    servers.set(args[2], { command: args[at + 1], args: args.slice(at + 2) });
    save();
} else if (args[0] === 'mcp' && args[1] === 'remove') {
    servers.delete(args[2]);
    save();
} else {
    process.exit(2);
}
