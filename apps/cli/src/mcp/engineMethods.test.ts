import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { PairingRequestState } from '@chatic/runtime/api';

import { desktopConfigPath } from '../connect/claude';
import type { ConnectEnv } from '../connect/claude';
import { pairMethods, pairStateOf, registerMethods, settingsChange, settingsMethods } from './engineMethods';
import type { Pair } from './engineMethods';

const OFF = { tier: 'off', allowRooms: [], rateLimit: { perMinute: 10, perHour: 100 } };

describe('settings methods', () => {
    let profile: string;
    beforeEach(() => {
        profile = mkdtempSync(join(tmpdir(), 'dou-engine-settings-'));
        writeFileSync(join(profile, 'settings.json'), JSON.stringify(OFF));
    });
    afterEach(() => rmSync(profile, { recursive: true, force: true }));

    const methods = () => settingsMethods({ profile, place: () => ({ cloudId: 'c1', siteId: 's1' }) });
    const saved = () => JSON.parse(readFileSync(join(profile, 'settings.json'), 'utf8'));

    it('turns params into rooms options', () => {
        expect(settingsChange({ tier: 'read', allowRooms: ['*'], perMinute: 5 })).toEqual({
            tier: 'read',
            allow: '*',
            perMinute: '5',
        });
        expect(() => settingsChange({ allowRooms: 'r1' })).toThrow(/allowRooms/);
        expect(() => settingsChange({ perHour: '9' })).toThrow(/perHour/);
    });

    it('reads the saved settings, keeping * as every room', async () => {
        writeFileSync(join(profile, 'settings.json'), JSON.stringify({ ...OFF, tier: 'read', allowRooms: ['*'] }));
        const result = (await methods()['dou/settings/get']({})) as { settings: { allowRooms: string[] } };
        expect(result.settings.allowRooms).toEqual(['*']);
    });

    it('reports a widening on a dry run without saving it', async () => {
        const result = (await methods()['dou/settings/set']({ tier: 'write', allowRooms: ['*'], dryRun: true })) as {
            widened: boolean;
            saved: boolean;
            after: { tier: string };
        };
        expect(result).toMatchObject({ widened: true, saved: false, after: { tier: 'write' } });
        expect(saved()).toEqual(OFF);
    });

    it('saves a change and refuses a bad tier', async () => {
        await methods()['dou/settings/set']({ tier: 'read', allowRooms: ['r1'] });
        expect(saved()).toMatchObject({ tier: 'read', allowRooms: ['r1'], scope: { cloudId: 'c1', siteId: 's1' } });
        await expect(methods()['dou/settings/set']({ tier: 'root' })).rejects.toThrow();
        expect(saved().tier).toBe('read');
    });

    it('saves pushRooms and keeps them through a later change', async () => {
        await methods()['dou/settings/set']({ tier: 'read', allowRooms: ['r1'], pushRooms: ['r1'] });
        await methods()['dou/settings/set']({ tier: 'write' });
        expect(saved()).toMatchObject({ tier: 'write', pushRooms: ['r1'] });
        await expect(methods()['dou/settings/set']({ pushRooms: [1] })).rejects.toThrow(/pushRooms/);
    });
});

const fakeEnv = (home: string, claudeInstalled: boolean) => {
    const calls: string[][] = [];
    const env: ConnectEnv = {
        home,
        platform: 'darwin',
        exists: existsSync,
        read: path => (existsSync(path) ? readFileSync(path, 'utf8') : null),
        exec: async (file, args) => {
            calls.push([file, ...args]);
            return claudeInstalled ? { code: 0, stdout: '', stderr: '' } : { code: 127, stdout: '', stderr: '' };
        },
    };
    return { env, calls };
};

describe('register methods', () => {
    let home: string;
    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), 'dou-engine-register-'));
    });
    afterEach(() => rmSync(home, { recursive: true, force: true }));

    const host = { execPath: '/usr/local/bin/node', argv1: '/usr/local/lib/dou/main.mjs' } as never;

    it('lists each Claude app as not installed, not registered, registered or different', async () => {
        const { env } = fakeEnv(home, false);
        const prod = join(home, '.dou', 'prod');
        const list = registerMethods({ profile: prod, stage: 'prod', env, host })['dou/register/list'];
        expect(await list({})).toMatchObject({
            name: 'dou',
            claudeCode: 'not-installed',
            claudeDesktop: 'not-installed',
            command: `/usr/local/bin/node /usr/local/lib/dou/main.mjs mcp --hub --profile ${prod}`,
        });

        const config = desktopConfigPath(env);
        mkdirSync(dirname(config), { recursive: true });
        expect(await list({})).toMatchObject({ claudeDesktop: 'not-registered' });

        const entry = (profile: string) => ({
            mcpServers: { dou: { command: '/bin/dou', args: ['mcp', '--profile', profile] } },
        });
        writeFileSync(config, JSON.stringify(entry(prod)));
        expect(await list({})).toMatchObject({ claudeDesktop: 'registered' });
        writeFileSync(config, JSON.stringify(entry('/p/other')));
        expect(await list({})).toMatchObject({ claudeDesktop: 'different' });
    });

    it('registers a second profile under its own name next to the default dou', async () => {
        const { env, calls } = fakeEnv(home, true);
        const prod = join(home, '.dou', 'prod');
        const second = join(home, '.dou', 'prod-2');
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({ mcpServers: { dou: { command: '/bin/dou', args: ['mcp', '--profile', prod] } } })
        );
        const methods = registerMethods({ profile: second, stage: 'prod', env, host });
        const older = registerMethods({ profile: prod, stage: 'prod', env, host })['dou/register/list'];
        expect(await older({})).toMatchObject({ claudeCode: 'registered', registeredAs: ['claude-code:dou'] });
        expect(await methods['dou/register/list']({})).toMatchObject({
            name: 'dou-prod-2',
            claudeCode: 'not-registered',
        });
        expect(await methods['dou/register/add']({ target: 'claude-code' })).toEqual({
            connected: 'claude-code',
            name: 'dou-prod-2',
        });
        expect(calls).not.toContainEqual(['claude', 'mcp', 'remove', '--scope', 'user', 'dou']);
        expect(calls).toContainEqual([
            'claude',
            'mcp',
            'add',
            '--scope',
            'user',
            'dou-prod-2',
            '--',
            '/usr/local/bin/node',
            '/usr/local/lib/dou/main.mjs',
            'mcp',
            '--profile',
            second,
        ]);
        const rules = JSON.parse(readFileSync(join(home, '.claude', 'settings.json'), 'utf8'));
        expect(rules.permissions.allow).toContain('mcp__dou-prod-2__rooms_list');
    });

    it('shows a profile registered under an older name as registered, with that name', async () => {
        const { env } = fakeEnv(home, true);
        const second = join(home, '.dou', 'prod-2');
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({ mcpServers: { dou: { command: '/bin/dou', args: ['mcp', '--profile', second] } } })
        );
        const list = registerMethods({ profile: second, stage: 'prod', env, host })['dou/register/list'];
        expect(await list({})).toMatchObject({
            name: 'dou-prod-2',
            claudeCode: 'registered',
            registeredAs: ['claude-code:dou'],
        });
        const prod = registerMethods({ profile: join(home, '.dou', 'prod'), stage: 'prod', env, host });
        expect(await prod['dou/register/list']({})).toMatchObject({ claudeCode: 'different', registeredAs: [] });
    });

    it('registers the program it was given instead of the one running it, and finds it again', async () => {
        const { env, calls } = fakeEnv(home, true);
        const program = [
            '/usr/bin/env',
            'ELECTRON_RUN_AS_NODE=1',
            '/A/DoU.app/Contents/MacOS/DoU',
            '/A/engine/main.mjs',
        ];
        const methods = registerMethods({ profile: '/p/prod', stage: 'prod', env, host, program });
        expect(await methods['dou/register/list']({})).toMatchObject({
            argv: [...program, 'mcp', '--profile', '/p/prod'],
        });
        await methods['dou/register/add']({ target: 'claude-code' });
        const windows = registerMethods({ profile: '/p/prod', stage: 'prod', env, host, program: program.slice(1) });
        expect(await windows['dou/register/list']({})).toMatchObject({
            argv: [...program.slice(2), 'mcp', '--profile', '/p/prod'],
            env: { ELECTRON_RUN_AS_NODE: '1' },
            command: `${program.slice(1).join(' ')} mcp --profile /p/prod`,
        });
        expect(calls).toContainEqual([
            'claude',
            'mcp',
            'add',
            '--scope',
            'user',
            expect.any(String),
            '--',
            ...program,
            'mcp',
            '--profile',
            '/p/prod',
        ]);
        const [command, ...rest] = program;
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({ mcpServers: { dou: { command, args: [...rest, 'mcp', '--profile', '/p/prod'] } } })
        );
        expect(await methods['dou/register/list']({})).toMatchObject({ claudeCode: 'registered' });
    });

    it('lists, adds and removes codex through the codex command', async () => {
        const servers: unknown[] = [];
        const calls: string[][] = [];
        const env: ConnectEnv = {
            home,
            platform: 'darwin',
            exists: existsSync,
            read: path => (existsSync(path) ? readFileSync(path, 'utf8') : null),
            exec: async (file, args) => {
                calls.push([file, ...args]);
                if (file !== 'codex') return { code: 127, stdout: '', stderr: '' };
                if (args[1] === 'list') return { code: 0, stdout: JSON.stringify(servers), stderr: '' };
                if (args[1] === 'add') {
                    const at = args.indexOf('--');
                    servers.push({ name: args[2], transport: { command: args[at + 1], args: args.slice(at + 2) } });
                }
                return { code: 0, stdout: '', stderr: '' };
            },
        };
        const methods = registerMethods({ profile: '/p/prod', stage: 'prod', env, host });
        expect(await methods['dou/register/list']({})).toMatchObject({ codex: 'not-registered' });
        expect(await methods['dou/register/add']({ target: 'codex' })).toEqual({
            connected: 'codex',
            name: 'dou-prod',
        });
        expect(await methods['dou/register/list']({})).toMatchObject({
            codex: 'registered',
            registeredAs: expect.arrayContaining(['codex:dou-prod']),
        });
        expect(await methods['dou/register/remove']({ target: 'codex' })).toEqual({ removed: ['codex:dou-prod'] });
        expect(calls).toContainEqual(['codex', 'mcp', 'remove', 'dou-prod']);
    });

    it('registers under the name its host gives instead of the profile folder', async () => {
        const servers: unknown[] = [];
        const env: ConnectEnv = {
            home,
            platform: 'darwin',
            exists: existsSync,
            read: path => (existsSync(path) ? readFileSync(path, 'utf8') : null),
            exec: async (file, args) => {
                if (file !== 'codex') return { code: 127, stdout: '', stderr: '' };
                if (args[1] === 'list') return { code: 0, stdout: JSON.stringify(servers), stderr: '' };
                if (args[1] === 'add') {
                    const at = args.indexOf('--');
                    servers.push({ name: args[2], transport: { command: args[at + 1], args: args.slice(at + 2) } });
                }
                return { code: 0, stdout: '', stderr: '' };
            },
        };
        const methods = registerMethods({ profile: '/p/engine', stage: 'prod', env, host, name: 'dou-desktop' });
        expect(await methods['dou/register/list']({})).toMatchObject({ name: 'dou-desktop' });
        expect(await methods['dou/register/add']({ target: 'codex' })).toEqual({
            connected: 'codex',
            name: 'dou-desktop',
        });
        expect(await methods['dou/register/list']({})).toMatchObject({
            codex: 'registered',
            registeredAs: ['codex:dou-desktop'],
        });
    });

    it('rejects a codex remove that did not happen instead of answering nothing removed', async () => {
        const env: ConnectEnv = {
            home,
            platform: 'darwin',
            exists: existsSync,
            read: path => (existsSync(path) ? readFileSync(path, 'utf8') : null),
            exec: async (file, args) =>
                file === 'codex' && args[1] === 'list'
                    ? { code: 1, stdout: '', stderr: 'boom' }
                    : { code: 127, stdout: '', stderr: '' },
        };
        const remove = registerMethods({ profile: '/p/prod', stage: 'prod', env, host })['dou/register/remove'];
        await expect(remove({ target: 'codex' })).rejects.toMatchObject({ code: 'register_failed' });
    });

    it('says codex is not installed when the codex command is missing', async () => {
        const { env } = fakeEnv(home, false);
        const methods = registerMethods({ profile: '/p/prod', stage: 'prod', env, host });
        expect(await methods['dou/register/list']({})).toMatchObject({ codex: 'not-installed' });
        await expect(methods['dou/register/add']({ target: 'codex' })).rejects.toThrow(/codex command/);
    });

    it('refuses an unknown target', async () => {
        const { env } = fakeEnv(home, true);
        const methods = registerMethods({ profile: '/p/prod', stage: 'prod', env, host });
        await expect(methods['dou/register/add']({ target: 'cursor' })).rejects.toThrow(/target/);
        await expect(methods['dou/register/remove']({})).rejects.toThrow(/target/);
    });

    it('refuses Claude Code when the claude command is missing', async () => {
        const { env } = fakeEnv(home, false);
        const add = registerMethods({ profile: '/p/prod', stage: 'prod', env, host })['dou/register/add'];
        await expect(add({ target: 'claude-code' })).rejects.toThrow(/claude command/);
    });
});

describe('pair methods', () => {
    it('maps pairing states to what the app shows', () => {
        const at = (state: PairingRequestState) => pairStateOf(state);
        expect(at({ phase: 'requesting' } as PairingRequestState)).toEqual({ phase: 'starting' });
        expect(at({ phase: 'waiting', code: 'K7Q4MD', expiredAt: 9, pairingId: 'p1' } as PairingRequestState)).toEqual({
            phase: 'waiting',
            code: 'K7Q4MD',
            expiredAt: 9,
            pairingId: 'p1',
        });
        expect(at({ phase: 'denied' } as PairingRequestState)).toEqual({
            phase: 'failed',
            message: 'The phone denied the sign-in.',
        });
    });

    it('reports the code while waiting, refuses a second start and ends done', async () => {
        let finish: (state: PairingRequestState) => void = () => undefined;
        const pair: Pair = (async ({ onChange }: { onChange?: (state: PairingRequestState) => void }) => {
            onChange?.({ phase: 'waiting', code: 'K7Q4MD', expiredAt: 9, pairingId: 'p1' } as PairingRequestState);
            return new Promise<PairingRequestState>(resolve => (finish = resolve));
        }) as unknown as Pair;
        const methods = pairMethods(pair);
        await methods['dou/pair/start']({});
        expect(await methods['dou/pair/state']({})).toMatchObject({ phase: 'waiting', code: 'K7Q4MD' });
        await expect(methods['dou/pair/start']({})).rejects.toThrow(/already/);
        finish({ phase: 'done' } as PairingRequestState);
        await new Promise(resolve => setImmediate(resolve));
        expect(await methods['dou/pair/state']({})).toEqual({ phase: 'done' });
    });

    it('fails at once with the reason when the engine has no server address', async () => {
        const pair = jest.fn() as unknown as Pair;
        const methods = pairMethods(pair, { unconfiguredReason: 'no server address' });
        expect(await methods['dou/pair/start']({})).toEqual({
            phase: 'failed',
            message: 'no server address',
            reason: 'no_server',
        });
        expect(await methods['dou/pair/state']({})).toMatchObject({ reason: 'no_server' });
        expect(pair).not.toHaveBeenCalled();
    });

    it('names the device DoU Agent only when the Agent window asks', async () => {
        const pair = jest.fn(() => new Promise<PairingRequestState>(() => undefined)) as unknown as Pair;
        const methods = pairMethods(pair, { agentDeviceName: () => 'Mina의 MacBook · DoU Agent' });
        await methods['dou/pair/start']({ client: 'agent' });
        expect(pair).toHaveBeenLastCalledWith(expect.objectContaining({ deviceName: 'Mina의 MacBook · DoU Agent' }));
        await methods['dou/pair/cancel']({});
        await methods['dou/pair/start']({});
        expect(pair).toHaveBeenLastCalledWith(expect.not.objectContaining({ deviceName: expect.anything() }));
        await methods['dou/pair/cancel']({});
        await expect(methods['dou/pair/start']({ client: 'phone' })).rejects.toThrow(/client/);
    });

    it('goes back to idle when cancelled', async () => {
        const pair: Pair = (({ signal }: { signal: AbortSignal }) =>
            new Promise((_, reject) =>
                signal.addEventListener('abort', () => reject(new Error('aborted')))
            )) as unknown as Pair;
        const methods = pairMethods(pair);
        await methods['dou/pair/start']({});
        expect(await methods['dou/pair/cancel']({})).toEqual({ phase: 'idle' });
        await new Promise(resolve => setImmediate(resolve));
        expect(await methods['dou/pair/state']({})).toEqual({ phase: 'idle' });
    });
});
