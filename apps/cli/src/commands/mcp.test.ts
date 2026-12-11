import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';

import { listenMcp } from '../mcp/socket';
import type { ServiceHost } from '../service/host';
import { plistPath, renderPlist } from '../service/launchd';
import { encodeTask, renderTask, taskFile } from '../service/windows';
import { mcpArgs, mcpPipe, wakeEngine } from './mcp';

const posix = process.platform === 'win32' ? describe.skip : describe;

const fakeHost = (home: string, loaded: boolean) => {
    const calls: string[][] = [];
    const host: ServiceHost = {
        platform: 'darwin',
        home,
        uid: 501,
        execPath: '/opt/homebrew/bin/dou',
        argv1: undefined,
        exec: async (file, args) => {
            calls.push([file, ...args]);
            return { code: args[0] === 'print' && !loaded ? 113 : 0, stdout: '', stderr: '' };
        },
    };
    return { host, calls };
};

const capture = () => {
    const err: string[] = [];
    return { err, io: { out: () => undefined, err: (line: string) => err.push(line) } };
};

describe('mcpArgs', () => {
    it('takes only the registered shape and leaves everything else to the full cli', () => {
        expect(mcpArgs(['mcp', '--profile', '/p/x'])).toEqual({ profile: resolve('/p/x'), stage: 'prod', hub: false });
        expect(mcpArgs(['--profile=/p/x', '--dev', 'mcp'])).toEqual({
            profile: resolve('/p/x'),
            stage: 'dev',
            hub: false,
        });
        expect(mcpArgs(['mcp', '--hub', '--profile', '/p/x'])).toEqual({
            profile: resolve('/p/x'),
            stage: 'prod',
            hub: true,
        });
        expect(mcpArgs(['mcp', '--hub', '--hub'])).toBeNull();
        expect(mcpArgs(['--dev', 'mcp'])?.profile).toMatch(/\.dou[\\/]dev$/);
        expect(mcpArgs(['mcp', '--help'])).toBeNull();
        expect(mcpArgs(['rooms', '--allow', 'mcp'])).toBeNull();
        expect(mcpArgs(['mcp', '--profile'])).toBeNull();
        expect(mcpArgs(['mcp', 'mcp'])).toBeNull();
    });
});

posix('dou mcp', () => {
    let root: string;
    let profile: string;
    beforeEach(() => {
        root = mkdtempSync(join(tmpdir(), 'dou-pipe-'));
        profile = join(root, 'p');
        mkdirSync(profile);
    });
    afterEach(() => rmSync(root, { recursive: true, force: true }));

    it('pipes stdin to mcp.sock and the answers back, and ends with the server', async () => {
        const listener = await listenMcp(profile, async line => {
            const { id } = JSON.parse(line) as { id: number };
            return JSON.stringify({ jsonrpc: '2.0', id, result: {} });
        });
        const input = new PassThrough();
        const output = new PassThrough();
        const chunks: string[] = [];
        output.on('data', chunk => chunks.push(String(chunk)));
        const { io, err } = capture();
        const done = mcpPipe({ io, host: fakeHost(root, false).host, input, output, profile, stage: 'prod' });
        input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
        await new Promise(resolve => setTimeout(resolve, 50));
        await listener.close();
        await expect(done).resolves.toBe(0);
        expect(chunks.join('')).toBe('{"jsonrpc":"2.0","id":1,"result":{}}\n');
        expect(err).toEqual([]);
    });

    it('keeps answers the server writes after stdin ended', async () => {
        const listener = await listenMcp(profile, async () => {
            await new Promise(resolve => setTimeout(resolve, 100));
            return '{"id":1}';
        });
        const input = new PassThrough();
        const output = new PassThrough();
        const { io } = capture();
        const done = mcpPipe({ io, host: fakeHost(root, false).host, input, output, profile, stage: 'prod' });
        input.end('{"id":1}\n');
        try {
            await expect(done).resolves.toBe(0);
            expect(String(output.read())).toBe('{"id":1}\n');
        } finally {
            await listener.close();
        }
    });

    it('ends quietly when stdout fails', async () => {
        const listener = await listenMcp(profile, async () => '{"id":1}');
        const input = new PassThrough();
        const output = new PassThrough();
        const { io } = capture();
        const done = mcpPipe({ io, host: fakeHost(root, false).host, input, output, profile, stage: 'prod' });
        await new Promise(resolve => setTimeout(resolve, 50));
        output.destroy(new Error('write EPIPE'));
        input.write('{"id":1}\n');
        try {
            await expect(done).resolves.toBe(0);
        } finally {
            await listener.close();
        }
    });

    it('starts nothing after dou stop and says how to start again', async () => {
        writeFileSync(join(profile, 'stopped'), 'x');
        const { host, calls } = fakeHost(root, false);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('stopped');
        expect(calls).toEqual([]);
        const { io, err } = capture();
        const started = Date.now();
        const code = await mcpPipe({
            io,
            host,
            input: new PassThrough(),
            output: new PassThrough(),
            profile,
            stage: 'prod',
        });
        expect(code).toBe(1);
        expect(err).toEqual([`DoU is stopped for ${profile}. Run: dou start`]);
        expect(Date.now() - started).toBeLessThan(1000);
    });

    it('wakes the engine when a stale socket refuses', async () => {
        writeFileSync(join(profile, 'mcp.sock'), '');
        const { host, calls } = fakeHost(root, false);
        const { io } = capture();
        const code = await mcpPipe({
            io,
            host: { ...host, platform: 'linux' },
            input: new PassThrough(),
            output: new PassThrough(),
            profile,
            stage: 'prod',
            waitMs: 300,
        });
        expect(code).toBe(1);
        expect(calls).toEqual([]);
        const mac = fakeHost(root, true);
        mkdirSync(join(root, 'Library', 'LaunchAgents'), { recursive: true });
        writeFileSync(
            plistPath(root, 'prod'),
            renderPlist({ label: 'x', program: ['/bin/dou'], profile, stage: 'prod', logFile: '/l' })
        );
        await mcpPipe({
            io,
            host: mac.host,
            input: new PassThrough(),
            output: new PassThrough(),
            profile,
            stage: 'prod',
            waitMs: 300,
        });
        expect(mac.calls.at(-1)).toEqual(['/bin/launchctl', 'kickstart', 'gui/501/io.chatic.dou.prod']);
    });

    it('says DoU is not running when the socket never appears', async () => {
        const { host } = fakeHost(root, false);
        const { io, err } = capture();
        const started = Date.now();
        const code = await mcpPipe({
            io,
            host: { ...host, platform: 'linux' },
            input: new PassThrough(),
            output: new PassThrough(),
            profile,
            stage: 'prod',
            waitMs: 300,
        });
        expect(code).toBe(1);
        expect(err).toEqual([`DoU is not running for ${profile}. Run: dou start`]);
        expect(Date.now() - started).toBeLessThan(2000);
    });

    it('reports a socket that does not answer in one line after the wait', async () => {
        writeFileSync(join(profile, 'mcp.sock'), '');
        const { io, err } = capture();
        const code = await mcpPipe({
            io,
            host: fakeHost(root, false).host,
            input: new PassThrough(),
            output: new PassThrough(),
            profile,
            stage: 'prod',
            waitMs: 300,
        });
        expect(code).toBe(1);
        expect(err).toHaveLength(1);
        expect(err[0]).toContain(`cannot reach the DoU MCP server of ${profile}`);
        expect(err[0]).not.toContain('\n');
    });

    it('refuses a profile whose socket path is too long without starting anything', async () => {
        const { host, calls } = fakeHost(root, false);
        const { io, err } = capture();
        const code = await mcpPipe({
            io,
            host,
            input: new PassThrough(),
            output: new PassThrough(),
            profile: `/${'p'.repeat(120)}`,
            stage: 'prod',
        });
        expect(code).toBe(1);
        expect(err[0]).toContain('Use a shorter --profile.');
        expect(calls).toEqual([]);
    });
});

posix('waking the engine', () => {
    let home: string;
    let profile: string;
    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), 'dou-wake-'));
        profile = join(home, 'p');
        mkdirSync(join(home, 'Library', 'LaunchAgents'), { recursive: true });
    });
    afterEach(() => rmSync(home, { recursive: true, force: true }));

    const agentFor = (file: string, served: string) =>
        writeFileSync(
            file,
            renderPlist({ label: 'x', program: ['/bin/dou'], profile: served, stage: 'prod', logFile: '/l' })
        );

    it('kickstarts the loaded agent that serves the profile', async () => {
        agentFor(plistPath(home, 'prod'), profile);
        const { host, calls } = fakeHost(home, true);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('kickstarted');
        expect(calls.at(-1)).toEqual(['/bin/launchctl', 'kickstart', 'gui/501/io.chatic.dou.prod']);
    });

    it('kickstarts a loaded agent under another label that serves the profile', async () => {
        const other = join(home, 'Library', 'LaunchAgents', 'local.dou-prod-agent.plist');
        agentFor(other, profile);
        const { host, calls } = fakeHost(home, true);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('kickstarted');
        expect(calls.at(-1)).toEqual(['/bin/launchctl', 'kickstart', 'gui/501/local.dou-prod-agent']);
        expect(existsSync(plistPath(home, 'prod'))).toBe(false);
    });

    it('waits for an unloaded agent that serves the profile instead of loading it, as a command paused it', async () => {
        agentFor(plistPath(home, 'prod'), profile);
        const { host, calls } = fakeHost(home, false);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('waiting');
        expect(calls).toEqual([['/bin/launchctl', 'print', 'gui/501/io.chatic.dou.prod']]);
    });

    it('leaves a loaded stage job alone when its plist is gone', async () => {
        const { host, calls } = fakeHost(home, true);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('none');
        expect(calls).toEqual([['/bin/launchctl', 'print', 'gui/501/io.chatic.dou.prod']]);
        expect(existsSync(profile)).toBe(false);
    });

    it('keeps waiting when another pipe loaded the agent first', async () => {
        let prints = 0;
        const { host } = fakeHost(home, false);
        const racing: ServiceHost = {
            ...host,
            exec: async (_file, args) => {
                if (args[0] === 'print') prints += 1;
                if (args[0] === 'print') {
                    return { code: prints === 1 || prints === 2 ? 113 : 0, stdout: '', stderr: '' };
                }
                return { code: args[0] === 'bootstrap' ? 5 : 0, stdout: '', stderr: 'already loaded' };
            },
        };
        await expect(wakeEngine(racing, { profile, stage: 'prod' })).resolves.toBe('waiting');
    });

    it('starts a new agent when none exists, claiming the profile for the stage', async () => {
        const { host, calls } = fakeHost(home, false);
        await expect(wakeEngine(host, { profile, stage: 'dev' })).resolves.toBe('started');
        expect(readFileSync(plistPath(home, 'dev'), 'utf8')).toContain('<string>serve</string>');
        expect(readFileSync(join(profile, 'stage'), 'utf8').trim()).toBe('dev');
        expect(calls.at(-1)).toEqual(['/bin/launchctl', 'bootstrap', 'gui/501', plistPath(home, 'dev')]);
    });

    it('leaves the stage agent alone when it serves another profile', async () => {
        agentFor(plistPath(home, 'prod'), join(home, 'elsewhere'));
        const { host, calls } = fakeHost(home, true);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('none');
        expect(calls).toEqual([]);
        expect(readFileSync(plistPath(home, 'prod'), 'utf8')).toContain('elsewhere');
    });

    it('refuses a profile of the other stage', async () => {
        mkdirSync(profile);
        writeFileSync(join(profile, 'stage'), 'dev\n');
        const { host } = fakeHost(home, false);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toEqual({
            failed: expect.stringContaining('is a dev profile'),
        });
        expect(existsSync(plistPath(home, 'prod'))).toBe(false);
    });
});

describe('waking the engine on Windows', () => {
    let home: string;
    let profile: string;
    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), 'dou-wake-win-'));
        profile = join(home, 'p');
    });
    afterEach(() => rmSync(home, { recursive: true, force: true }));

    const windowsHost = (state: 'missing' | 'enabled' | 'disabled', runEntry = false) => {
        const calls: string[][] = [];
        const launched: string[] = [];
        const host: ServiceHost = {
            platform: 'win32',
            home,
            uid: 0,
            execPath: 'C:\\Program Files\\DoU\\dou.exe',
            argv1: undefined,
            user: 'PC\\u',
            launch: command => launched.push(command),
            exec: async (file, args) => {
                calls.push([file, ...args]);
                if (args[0] === '/Query') {
                    if (state === 'missing') return { code: 1, stdout: '', stderr: '' };
                    return { code: 0, stdout: `<Enabled>${state === 'enabled'}</Enabled>`, stderr: '' };
                }
                if (file === 'reg.exe' && args[0] === 'query') {
                    return { code: runEntry ? 0 : 1, stdout: '', stderr: '' };
                }
                return { code: 0, stdout: '', stderr: '' };
            },
        };
        return { host, calls, launched };
    };

    const taskFor = (stage: 'prod' | 'dev', served: string) => {
        mkdirSync(join(home, 'AppData', 'Local', 'DoU', 'service'), { recursive: true });
        writeFileSync(
            taskFile(home, stage),
            encodeTask(
                renderTask({
                    stage,
                    user: 'PC\\u',
                    program: ['C:\\d.exe'],
                    profile: served,
                    logFile: 'C:\\l',
                    start: new Date(),
                })
            )
        );
    };

    it('runs the enabled task that serves the profile', async () => {
        taskFor('prod', profile);
        const { host, calls } = windowsHost('enabled');
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('kickstarted');
        expect(calls.at(-1)).toEqual(['schtasks.exe', '/Run', '/TN', 'io.chatic.dou.prod']);
    });

    it('waits for a disabled task, as a command paused it', async () => {
        taskFor('prod', profile);
        const { host, calls } = windowsHost('disabled');
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('waiting');
        expect(calls).toEqual([['schtasks.exe', '/Query', '/TN', 'io.chatic.dou.prod', '/XML']]);
    });

    it('starts the Run entry command when the task fell back to the Run key', async () => {
        taskFor('prod', profile);
        const { host, launched } = windowsHost('missing', true);
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('kickstarted');
        expect(launched[0]).toContain(`--profile ${profile} --log-file`);
    });

    it('creates the task when none exists, claiming the profile for the stage', async () => {
        const { host, calls } = windowsHost('missing');
        await expect(wakeEngine(host, { profile, stage: 'dev' })).resolves.toBe('started');
        expect(readFileSync(join(profile, 'stage'), 'utf8').trim()).toBe('dev');
        expect(calls.at(-1)).toEqual(['schtasks.exe', '/Run', '/TN', 'io.chatic.dou.dev']);
    });

    it('starts nothing after dou stop', async () => {
        mkdirSync(profile);
        writeFileSync(join(profile, 'stopped'), 'x');
        const { host, calls } = windowsHost('missing');
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('stopped');
        expect(calls).toEqual([]);
    });

    it('leaves the stage task alone when it serves another profile', async () => {
        taskFor('prod', join(home, 'elsewhere'));
        const { host, calls } = windowsHost('enabled');
        await expect(wakeEngine(host, { profile, stage: 'prod' })).resolves.toBe('none');
        expect(calls).toEqual([['schtasks.exe', '/Query', '/TN', 'io.chatic.dou.prod', '/XML']]);
    });
});
