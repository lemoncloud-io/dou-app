import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { connectClaude, desktopConfigPath, findDouMcp, findRegistrations, serverName } from './claude';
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

    it('finds dou-mcp registrations in Claude Code user and project scopes and in Claude Desktop', () => {
        const server = (profile: string) => ({
            command: '/Apps/DoU.app/Contents/MacOS/dou-mcp',
            args: ['--profile', profile],
        });
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({
                mcpServers: { dou: server('/p/prod'), other: { command: 'node', args: [] } },
                projects: { '/x': { mcpServers: { 'dou-prod': server('/p/legacy') } } },
            })
        );
        const { env } = fakeEnv(home);
        mkdirSync(join(home, 'Library', 'Application Support', 'Claude'), { recursive: true });
        writeFileSync(desktopConfigPath(env), JSON.stringify({ mcpServers: { dou: server('/p/app') } }));
        expect(findRegistrations(env)).toEqual([
            { where: 'claude-code', name: 'dou', command: server('').command, profile: '/p/prod' },
            { where: 'claude-code-project', name: 'dou-prod', command: server('').command, profile: '/p/legacy' },
            { where: 'claude-desktop', name: 'dou', command: server('').command, profile: '/p/app' },
        ]);
    });

    it('registers with claude mcp add as an argument vector', async () => {
        const { env, calls } = fakeEnv(home);
        const result = await connectClaude(env, {
            stage: 'dev',
            profile: '/p/dev',
            douMcp: '/bin/dou-mcp',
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
            '/bin/dou-mcp',
            '--profile',
            '/p/dev',
        ]);
    });

    it('reports a clash with another profile instead of overwriting it, and replaces it when asked', async () => {
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({ mcpServers: { dou: { command: '/old/dou-mcp', args: ['--profile', '/old'] } } })
        );
        const { env, calls } = fakeEnv(home);
        const request = { stage: 'prod' as const, profile: '/p/prod', douMcp: '/bin/dou-mcp', replace: false };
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
            douMcp: '/bin/dou-mcp',
            replace: false,
        });
        expect(result).toEqual({ connected: 'claude-desktop', name: 'dou' });
        const config = JSON.parse(readFileSync(desktopConfigPath(env), 'utf8'));
        expect(config).toEqual({
            theme: 'dark',
            mcpServers: { other: { command: 'x' }, dou: { command: '/bin/dou-mcp', args: ['--profile', '/p/prod'] } },
        });
        expect(existsSync(`${desktopConfigPath(env)}.dou-backup`)).toBe(true);
    });

    it('finds dou-mcp beside the executable, preferring the Homebrew bin link over the Cellar path', () => {
        const env = { ...fakeEnv(home).env, exists: (path: string) => path === '/opt/homebrew/bin/dou-mcp' };
        expect(findDouMcp('/opt/homebrew/Cellar/dou/1.2.0/bin/dou', undefined, env)).toBe('/opt/homebrew/bin/dou-mcp');
        const bundle = { ...env, exists: (path: string) => path === '/Apps/DoU.app/Contents/MacOS/dou-mcp' };
        expect(findDouMcp('/Apps/DoU.app/Contents/MacOS/dou', undefined, bundle)).toBe(
            '/Apps/DoU.app/Contents/MacOS/dou-mcp'
        );
        expect(findDouMcp('/nowhere/dou', undefined, { ...env, exists: () => false })).toBeNull();
    });
});
