import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    claudeSettingsPath,
    connectClaude,
    desktopConfigPath,
    findRegistrations,
    grantClaudeCodePermissions,
    mcpCommandLine,
    programFor,
    serverName,
} from './claude';
import type { ConnectEnv } from './claude';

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

    it('names the server by stage', () => {
        expect(serverName('prod')).toBe('dou');
        expect(serverName('dev')).toBe('dou-dev');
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

    it('reports a clash with another profile instead of overwriting it, and replaces it when asked', async () => {
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({ mcpServers: { dou: { command: '/old/dou-mcp', args: ['--profile', '/old'] } } })
        );
        const { env, calls } = fakeEnv(home);
        const request = { stage: 'prod' as const, profile: '/p/prod', program: ['/bin/dou'], replace: false };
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
        const result = await connectClaude(env, {
            stage: 'prod',
            profile: '/p/prod',
            program: ['/bin/dou'],
            replace: false,
        });
        expect(result).toEqual({ connected: 'claude-desktop', name: 'dou' });
        const config = JSON.parse(readFileSync(desktopConfigPath(env), 'utf8'));
        expect(config).toEqual({
            theme: 'dark',
            mcpServers: {
                other: { command: 'x' },
                dou: { command: '/bin/dou', args: ['mcp', '--profile', '/p/prod'] },
            },
        });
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
        expect(saved.permissions.ask).toEqual(['Bash(rm *)', 'mcp__dou__settings_update']);
        expect(existsSync(`${claudeSettingsPath(env)}.dou-backup`)).toBe(true);
        expect(grantClaudeCodePermissions(env, 'dou')).toEqual({ added: [] });
    });

    it('creates Claude Code settings when there are none and refuses to touch a file that is not JSON', () => {
        const { env } = fakeEnv(home);
        expect('added' in grantClaudeCodePermissions(env, 'dou-dev')).toBe(true);
        const saved = JSON.parse(readFileSync(claudeSettingsPath(env), 'utf8'));
        expect(saved.permissions.allow[0]).toBe('mcp__dou-dev__clouds_list');
        expect(saved.permissions.ask).toEqual(['mcp__dou-dev__settings_update']);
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

    it('leaves other programs as they are', () => {
        expect(programFor('git', () => '/Users/me/.local/bin/claude')).toBe('git');
    });
});
