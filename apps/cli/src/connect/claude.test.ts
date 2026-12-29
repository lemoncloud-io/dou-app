import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
    claudeSettingsPath,
    conflicts,
    connectClaude,
    defaultConnectEnv,
    desktopConfigPath,
    disconnectProfile,
    findRegistrations,
    grantClaudeCodePermissions,
    mcpCommandLine,
    douServers,
    registersHub,
    programFor,
    sameProfile,
    serverName,
} from './claude';
import type { ConnectEnv, Registration } from './claude';

const fakeEnv = (home: string, claudeInstalled = true) => {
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

describe('connecting Claude', () => {
    let home: string;
    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), 'dou-connect-'));
    });
    afterEach(() => rmSync(home, { recursive: true, force: true }));

    it('keeps dou for the default profile and names every other profile after its folder', () => {
        const dou = (name: string) => join('/home/a', '.dou', name);
        expect(serverName('prod', dou('prod'), '/home/a')).toBe('dou');
        expect(serverName('prod', `${dou('prod')}/`, '/home/a')).toBe('dou');
        expect(serverName('dev', dou('dev'), '/home/a')).toBe('dou-dev');
        expect(serverName('prod', dou('prod-2'), '/home/a')).toBe('dou-prod-2');
        expect(serverName('dev', dou('dev-3'), '/home/a')).toBe('dou-dev-3');
        expect(serverName('prod', dou('dev'), '/home/a')).toBe('dou-dev');
        expect(serverName('dev', dou('prod'), '/home/a')).toBe('dou-prod');
        expect(serverName('prod', '/work/Second Account', '/home/a')).toBe('dou-second-account');
        expect(serverName('prod', '/work/한글.프로필!', '/home/a')).toBe('dou-profile');
        expect(serverName('prod', `/work/${'x'.repeat(40)}`, '/home/a')).toBe(`dou-${'x'.repeat(32)}`);
    });

    it('finds the Claude Desktop config where each install keeps it', () => {
        const at = (platform: NodeJS.Platform, present: string[] = [], dirs: Partial<ConnectEnv> = {}): string =>
            desktopConfigPath({ ...fakeEnv('/home/a').env, platform, exists: path => present.includes(path), ...dirs });
        expect(at('darwin')).toBe('/home/a/Library/Application Support/Claude/claude_desktop_config.json');
        expect(at('linux')).toBe('/home/a/.config/Claude/claude_desktop_config.json');
        const win = { home: 'C:\\Users\\a', appData: 'D:\\Roaming', localAppData: 'D:\\Local' };
        expect(at('win32', [], win)).toBe('D:\\Roaming\\Claude\\claude_desktop_config.json');
        const store = 'D:\\Local\\Packages\\Claude_pzs8sxrjxfjjc\\LocalCache\\Roaming\\Claude';
        expect(at('win32', [store], win)).toBe(`${store}\\claude_desktop_config.json`);
        const roamingConfig = 'D:\\Roaming\\Claude\\claude_desktop_config.json';
        expect(at('win32', [store, roamingConfig], win)).toBe(roamingConfig);
        expect(at('win32', [store, roamingConfig, `${store}\\claude_desktop_config.json`], win)).toBe(
            `${store}\\claude_desktop_config.json`
        );
        expect(at('win32', [], { ...win, appData: '', localAppData: '' })).toBe(
            'C:\\Users\\a\\AppData\\Roaming\\Claude\\claude_desktop_config.json'
        );
        expect(at('win32', [], { home: 'C:\\Users\\a' })).toBe(
            'C:\\Users\\a\\AppData\\Roaming\\Claude\\claude_desktop_config.json'
        );
    });

    it('reads a Windows verbatim path and a symlinked profile as the same folder', () => {
        expect(serverName('prod', '\\\\?\\C:\\Users\\A\\.dou\\prod', 'C:\\Users\\a', 'win32')).toBe('dou');
        expect(serverName('prod', '\\\\?\\C:\\Users\\A\\.dou\\Prod-2', 'C:\\Users\\a', 'win32')).toBe('dou-prod-2');
        expect(sameProfile('C:\\Users\\a\\.dou\\prod', '\\\\?\\C:\\Users\\A\\.dou\\prod', 'win32')).toBe(true);
        const real = join(home, 'real');
        mkdirSync(join(real, 'prod'), { recursive: true });
        symlinkSync(real, join(home, '.dou'));
        const linked = join(home, '.dou', 'prod');
        expect(serverName('prod', join(real, 'prod'), home)).toBe('dou');
        expect(sameProfile(linked, join(real, 'prod'))).toBe(true);
    });

    it('calls a registration under the same name a conflict only when it points at another profile', () => {
        const row = (name: string, profile: string | null, where: Registration['where'] = 'claude-code') => ({
            where,
            name,
            command: '/bin/dou',
            profile,
            legacy: false,
        });
        const rows = [
            row('dou', '/h/.dou/prod'),
            row('dou-prod-2', '/h/.dou/prod-2/'),
            row('dou-prod-2', '/h/.dou/prod-2', 'claude-desktop'),
            row('dou-work', null),
        ];
        expect(conflicts(rows, 'claude-code', 'dou-prod-2', '/h/.dou/prod-2')).toEqual([]);
        expect(conflicts(rows, 'claude-code', 'dou-prod-3', '/h/.dou/prod-3')).toEqual([]);
        expect(conflicts(rows, 'claude-code', 'dou', '/h/.dou/prod-2')).toEqual([rows[0]]);
        expect(conflicts(rows, 'claude-desktop', 'dou-prod-2', '/x/prod-2')).toEqual([rows[2]]);
        expect(conflicts(rows, 'claude-code', 'dou-work', '/w/work')).toEqual([rows[3]]);
    });

    it('finds dou mcp and legacy dou-mcp registrations in Claude Code user and project scopes and in Claude Desktop', () => {
        const legacy = (profile: string) => ({
            command: '/Apps/DoU.app/Contents/MacOS/dou-mcp',
            args: ['--profile', profile],
        });
        const pipe = { command: '/opt/homebrew/bin/dou', args: ['mcp', '--profile', '/p/brew'] };
        const repo = { command: '/usr/bin/node', args: ['/w/dist/apps/cli/main.mjs', 'mcp', '--profile', '/p/repo'] };
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({
                mcpServers: {
                    dou: legacy('/p/prod'),
                    brew: pipe,
                    repo,
                    other: { command: 'node', args: ['server.js', 'mcp'] },
                    serve: { command: '/opt/homebrew/bin/dou', args: ['serve'] },
                    lookalike: { command: '/usr/bin/node', args: ['/x/main.mjs', 'mcp'] },
                },
                projects: { '/x': { mcpServers: { 'dou-prod': legacy('/p/legacy') } } },
            })
        );
        const { env } = fakeEnv(home);
        mkdirSync(join(home, 'Library', 'Application Support', 'Claude'), { recursive: true });
        writeFileSync(desktopConfigPath(env), JSON.stringify({ mcpServers: { dou: legacy('/p/app') } }));
        const appMcp = legacy('').command;
        expect(findRegistrations(env)).toEqual([
            { where: 'claude-code', name: 'dou', command: appMcp, profile: '/p/prod', legacy: true },
            { where: 'claude-code', name: 'brew', command: pipe.command, profile: '/p/brew', legacy: false },
            { where: 'claude-code', name: 'repo', command: repo.command, profile: '/p/repo', legacy: false },
            { where: 'claude-code-project', name: 'dou-prod', command: appMcp, profile: '/p/legacy', legacy: true },
            { where: 'claude-desktop', name: 'dou', command: appMcp, profile: '/p/app', legacy: true },
        ]);
    });

    it('builds the dou mcp command line from the stable program, with --dev for dev', () => {
        expect(mcpCommandLine(['/opt/homebrew/bin/dou'], '/p/prod', 'prod')).toEqual({
            command: '/opt/homebrew/bin/dou',
            args: ['mcp', '--profile', '/p/prod'],
        });
        expect(mcpCommandLine(['/usr/bin/node', '/w/main.mjs'], '/p/dev', 'dev')).toEqual({
            command: '/usr/bin/node',
            args: ['/w/main.mjs', 'mcp', '--profile', '/p/dev', '--dev'],
        });
        expect(mcpCommandLine(['ELECTRON_RUN_AS_NODE=1', 'C:\\DoU.exe', 'C:\\main.mjs'], 'C:\\p', 'prod')).toEqual({
            command: 'C:\\DoU.exe',
            args: ['C:\\main.mjs', 'mcp', '--profile', 'C:\\p'],
            env: { ELECTRON_RUN_AS_NODE: '1' },
        });
        expect(mcpCommandLine(['/bin/dou'], '/p/prod', 'prod', true).args).toEqual([
            'mcp',
            '--hub',
            '--profile',
            '/p/prod',
        ]);
    });

    it('registers the hub only for the stage default profile', () => {
        expect(registersHub('prod', `${home}/.dou/prod`, home, process.platform)).toBe(true);
        expect(registersHub('dev', `${home}/.dou/dev`, home, process.platform)).toBe(true);
        expect(registersHub('prod', `${home}/.dou/prod-2`, home, process.platform)).toBe(false);
        expect(
            douServers({ dou: { command: '/bin/dou', args: ['mcp', '--hub', '--profile', '/p'] } }, 'claude-code')
        ).toEqual([{ where: 'claude-code', name: 'dou', command: '/bin/dou', profile: '/p', legacy: false }]);
    });

    it('registers with claude mcp add as an argument vector', async () => {
        const { env, calls } = fakeEnv(home);
        const result = await connectClaude(env, {
            stage: 'dev',
            profile: '/p/dev',
            program: ['/bin/dou'],
            replace: false,
        });
        expect(result).toEqual({ connected: 'claude-code', name: 'dou-dev' });
        expect(calls.at(-1)).toEqual([
            'claude',
            'mcp',
            'add',
            '--scope',
            'user',
            'dou-dev',
            '--',
            '/bin/dou',
            'mcp',
            '--profile',
            '/p/dev',
            '--dev',
        ]);
    });

    it('gives the variables a program starts with to the server as its environment', async () => {
        const program = ['ELECTRON_RUN_AS_NODE=1', '/A/DoU', '/A/engine/main.mjs'];
        const request = { stage: 'prod' as const, profile: '/p/app', program, replace: false, name: 'dou-desktop' };
        const code = fakeEnv(home);
        expect(await connectClaude(code.env, request)).toEqual({ connected: 'claude-code', name: 'dou-desktop' });
        expect(code.calls.at(-1)).toEqual([
            'claude',
            'mcp',
            'add',
            '--scope',
            'user',
            'dou-desktop',
            '-e',
            'ELECTRON_RUN_AS_NODE=1',
            '--',
            '/A/DoU',
            '/A/engine/main.mjs',
            'mcp',
            '--profile',
            '/p/app',
        ]);
        const desktop = fakeEnv(home, false);
        mkdirSync(dirname(desktopConfigPath(desktop.env)), { recursive: true });
        expect(await connectClaude(desktop.env, request)).toEqual({ connected: 'claude-desktop', name: 'dou-desktop' });
        expect(JSON.parse(readFileSync(desktopConfigPath(desktop.env), 'utf8')).mcpServers['dou-desktop']).toEqual({
            command: '/A/DoU',
            args: ['/A/engine/main.mjs', 'mcp', '--profile', '/p/app'],
            env: { ELECTRON_RUN_AS_NODE: '1' },
        });
    });

    it('reports a clash with another profile instead of overwriting it, and replaces it when asked', async () => {
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({ mcpServers: { dou: { command: '/old/dou-mcp', args: ['--profile', '/old'] } } })
        );
        const { env, calls } = fakeEnv(home);
        const profile = join(home, '.dou', 'prod');
        const request = { stage: 'prod' as const, profile, program: ['/bin/dou'], replace: false };
        expect(await connectClaude(env, request)).toEqual({ conflict: [expect.objectContaining({ profile: '/old' })] });
        expect(calls).toEqual([['claude', '--version']]);
        await connectClaude(env, { ...request, replace: true });
        expect(calls).toContainEqual(['claude', 'mcp', 'remove', '--scope', 'user', 'dou']);
    });

    it('writes Claude Desktop config when the claude command is missing, keeping other servers and a backup', async () => {
        const { env } = fakeEnv(home, false);
        mkdirSync(join(home, 'Library', 'Application Support', 'Claude'), { recursive: true });
        writeFileSync(
            desktopConfigPath(env),
            JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } })
        );
        const prod = join(home, '.dou', 'prod');
        const second = join(home, '.dou', 'prod-2');
        const connect = (profile: string) =>
            connectClaude(env, { stage: 'prod', profile, program: ['/bin/dou'], replace: false });
        expect(await connect(prod)).toEqual({ connected: 'claude-desktop', name: 'dou' });
        expect(await connect(second)).toEqual({ connected: 'claude-desktop', name: 'dou-prod-2' });
        const config = JSON.parse(readFileSync(desktopConfigPath(env), 'utf8'));
        expect(config).toEqual({
            theme: 'dark',
            mcpServers: {
                other: { command: 'x' },
                dou: { command: '/bin/dou', args: ['mcp', '--hub', '--profile', prod] },
                'dou-prod-2': { command: '/bin/dou', args: ['mcp', '--profile', second] },
            },
        });
        expect(await disconnectProfile(env, second, 'claude-desktop')).toEqual(['claude-desktop:dou-prod-2']);
        expect(Object.keys(JSON.parse(readFileSync(desktopConfigPath(env), 'utf8')).mcpServers)).toEqual([
            'other',
            'dou',
        ]);
        expect(existsSync(`${desktopConfigPath(env)}.dou-backup`)).toBe(true);
    });

    it('lets Claude Code read DoU without asking and leaves posts to its own prompt, keeping the other rules', () => {
        const { env } = fakeEnv(home);
        mkdirSync(join(home, '.claude'), { recursive: true });
        writeFileSync(
            claudeSettingsPath(env),
            JSON.stringify({
                model: 'opus',
                permissions: {
                    allow: ['Bash(ls)', 'mcp__dou__message_send'],
                    ask: ['Bash(rm *)', 'mcp__dou__thread_reply'],
                    deny: ['Read(.env)'],
                },
            })
        );
        const first = grantClaudeCodePermissions(env, 'dou');
        expect('added' in first && first.added.length).toBeGreaterThan(0);
        const saved = JSON.parse(readFileSync(claudeSettingsPath(env), 'utf8'));
        expect(saved.model).toBe('opus');
        expect(saved.permissions.deny).toEqual(['Read(.env)']);
        expect(saved.permissions.allow).toEqual(
            expect.arrayContaining([
                'Bash(ls)',
                'mcp__dou__message_send',
                'mcp__dou__rooms_list',
                'mcp__dou__events_wait',
                'mcp__dou__messages_read',
            ])
        );
        expect(saved.permissions.allow).not.toContain('mcp__dou__thread_reply');
        expect(saved.permissions.allow).not.toContain('mcp__dou__image_send');
        expect(saved.permissions.ask).not.toContain('mcp__dou__image_send');
        expect(saved.permissions.ask).toEqual([
            'Bash(rm *)',
            'mcp__dou__settings_update',
            'mcp__dou__profile_delete',
            'mcp__dou__page_type',
            'mcp__dou__page_key',
            'mcp__dou__page_eval',
            'mcp__dou__mini_app_deploy',
            'mcp__dou__cloud_grant_use',
        ]);
        expect(saved.permissions.allow).toContain('mcp__dou__page_query');
        expect(saved.permissions.allow).toContain('mcp__dou__page_expect');
        expect(saved.permissions.allow).not.toContain('mcp__dou__page_navigate');
        expect(saved.permissions.allow).toContain('mcp__dou__mini_app_pack');
        expect(saved.permissions.allow).toContain('mcp__dou__cloud_grants_list');
        expect(saved.permissions.allow).not.toContain('mcp__dou__cloud_grant_use');
        expect(saved.permissions.allow).not.toContain('mcp__dou__page_click');
        expect(saved.permissions.allow).not.toContain('mcp__dou__page_eval');
        expect(existsSync(`${claudeSettingsPath(env)}.dou-backup`)).toBe(true);
        expect(grantClaudeCodePermissions(env, 'dou')).toEqual({ added: [] });
    });

    it('creates Claude Code settings when there are none and refuses to touch a file that is not JSON', () => {
        const { env } = fakeEnv(home);
        expect('added' in grantClaudeCodePermissions(env, 'dou-dev')).toBe(true);
        const saved = JSON.parse(readFileSync(claudeSettingsPath(env), 'utf8'));
        expect(saved.permissions.allow[0]).toBe('mcp__dou-dev__clouds_list');
        expect(saved.permissions.ask).toEqual([
            'mcp__dou-dev__settings_update',
            'mcp__dou-dev__profile_delete',
            'mcp__dou-dev__page_type',
            'mcp__dou-dev__page_key',
            'mcp__dou-dev__page_eval',
            'mcp__dou-dev__mini_app_deploy',
            'mcp__dou-dev__cloud_grant_use',
        ]);
        writeFileSync(claudeSettingsPath(env), '{ nope');
        expect(grantClaudeCodePermissions(env, 'dou')).toMatchObject({ failed: expect.stringContaining('not a JSON') });
    });
});

describe('finding claude for the engine', () => {
    it('runs the claude found in an install folder when the PATH misses it', () => {
        expect(programFor('claude', () => '/Users/me/.local/bin/claude')).toBe('/Users/me/.local/bin/claude');
    });

    it('falls back to the bare name when no install folder has claude', () => {
        expect(programFor('claude', () => null)).toBe('claude');
    });

    it('runs the codex found in an install folder too', () => {
        expect(programFor('codex', () => '/Users/me/.local/bin/codex')).toBe('/Users/me/.local/bin/codex');
    });

    it('reads a command that outlives its time as timed out, not as missing', async () => {
        expect((await defaultConnectEnv().exec('sleep', ['5'], { timeoutMs: 100 })).code).toBe(124);
        expect((await defaultConnectEnv().exec('/nonexistent/codex', ['--version'])).code).toBe(127);
    });

    it('leaves other programs as they are', () => {
        expect(programFor('git', () => '/Users/me/.local/bin/claude')).toBe('git');
    });
});
