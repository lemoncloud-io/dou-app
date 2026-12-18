import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createConnection } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [dou, electron, electronPipe] = process.argv.slice(2);
if (!dou) {
    console.error('usage: node windows-agent-smoke.mjs <dou> [<electron> <main.mjs>]');
    process.exit(2);
}

const failures = [];
const fail = message => {
    failures.push(message);
    console.log(`::error::${message}`);
};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const windows = process.platform === 'win32';
const profile = mkdtempSync(join(tmpdir(), 'dou-agent-'));
const endpointFile = join(profile, windows ? 'mcp.pipe' : 'mcp.sock');
const endpoint = () => (windows ? readFileSync(endpointFile, 'utf8').trim() : endpointFile);

const firstLine = (stream, send, timeoutMs) =>
    new Promise((resolve, reject) => {
        let buffer = '';
        const timer = setTimeout(() => reject(new Error('no answer')), timeoutMs);
        stream.setEncoding('utf8');
        stream.on('data', chunk => {
            buffer += chunk;
            const end = buffer.indexOf('\n');
            if (end < 0) return;
            clearTimeout(timer);
            resolve(JSON.parse(buffer.slice(0, end)));
        });
        stream.on('error', reject);
        send();
    });

const call = async (method, params = {}) => {
    const socket = createConnection(endpoint());
    try {
        const answer = await firstLine(
            socket,
            () => socket.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`),
            60_000
        );
        if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
        return answer.result;
    } finally {
        socket.destroy();
    }
};

const step = async (name, run) => {
    console.log(`== ${name}`);
    try {
        await run();
    } catch (error) {
        fail(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
};

const [douCommand, ...douPrefix] = dou.endsWith('.mjs') ? [process.execPath, dou] : [dou];
const engine = spawn(douCommand, [...douPrefix, '--profile', profile, 'serve'], {
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
});

const answers = () =>
    call('dou/status').then(
        () => true,
        () => false
    );

await step('the engine answers on its endpoint', async () => {
    for (let tries = 0; tries < 180; tries += 1) {
        if (existsSync(endpointFile) && (await answers())) {
            return;
        }
        await pause(500);
    }
    throw new Error(`${endpointFile} did not answer within 90 s`);
});

await step('it finds Claude Code and Codex', async () => {
    const list = await call('dou/register/list');
    console.log(JSON.stringify(list, null, 2));
    if (list.claudeCode === 'not-installed') throw new Error('Claude Code reads as not installed');
    if (list.codex === 'not-installed' || list.codex === 'unreadable') throw new Error(`Codex reads as ${list.codex}`);
});

for (const target of ['codex', 'claude-code']) {
    await step(`it registers itself with ${target}`, async () => {
        const added = await call('dou/register/add', { target });
        if (added.connected !== target) throw new Error(JSON.stringify(added));
        const list = await call('dou/register/list');
        const state = target === 'codex' ? list.codex : list.claudeCode;
        if (state !== 'registered') throw new Error(`${target} reads as ${state} after the add`);
    });
}

if (electron && electronPipe) {
    await step('the Electron binary run as Node pipes Claude to the engine', async () => {
        const pipe = spawn(electron, [electronPipe, 'mcp', '--profile', profile], {
            env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
            stdio: ['pipe', 'pipe', 'inherit'],
            windowsHide: true,
        });
        try {
            const initialize = {
                jsonrpc: '2.0',
                id: 1,
                method: 'initialize',
                params: {
                    protocolVersion: '2025-06-18',
                    capabilities: {},
                    clientInfo: { name: 'smoke', version: '1' },
                },
            };
            const answer = await firstLine(
                pipe.stdout,
                () => pipe.stdin.write(`${JSON.stringify(initialize)}\n`),
                30_000
            );
            if (!answer.result?.serverInfo) throw new Error(JSON.stringify(answer));
        } finally {
            pipe.stdin.end();
            pipe.kill();
        }
    });
}

for (const target of ['codex', 'claude-code']) {
    await call('dou/register/remove', { target }).catch(() => undefined);
}
engine.kill();
await pause(1000);
rmSync(profile, { recursive: true, force: true });

if (failures.length > 0) {
    console.log(`Failed: ${failures.join('; ')}`);
    process.exit(1);
}
console.log(
    'The engine finds Claude Code and Codex, registers itself with both, and answers through the Electron pipe.'
);
