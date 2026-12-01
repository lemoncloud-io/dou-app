import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CommandContext } from '../cli';
import type { ConnectEnv } from '../connect/claude';
import type { ServiceHost } from '../service/host';
import { connectCommand } from './connect';

describe('dou connect claude', () => {
    let home: string;
    beforeEach(() => {
        home = mkdtempSync(join(tmpdir(), 'dou-connect-cmd-'));
    });
    afterEach(() => rmSync(home, { recursive: true, force: true }));

    const run = async (execPath: string) => {
        const calls: string[][] = [];
        const out: string[] = [];
        const err: string[] = [];
        const connectEnv: ConnectEnv = {
            home,
            platform: 'darwin',
            exists: existsSync,
            read: path => (existsSync(path) ? readFileSync(path, 'utf8') : null),
            exec: async (file, args) => {
                calls.push([file, ...args]);
                return { code: 0, stdout: '', stderr: '' };
            },
        };
        const context = {
            io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) },
            profile: '/p/prod',
            stage: 'prod',
            connect: { target: 'claude' },
            connectEnv,
        } as unknown as CommandContext;
        const host = { execPath, argv1: undefined } as ServiceHost;
        const code = await connectCommand(context, host);
        return { code, calls, out, err };
    };

    it('registers dou mcp and lists the legacy and other-profile registrations it did not replace', async () => {
        writeFileSync(
            join(home, '.claude.json'),
            JSON.stringify({
                mcpServers: {
                    dou: { command: '/Apps/DoU.app/Contents/MacOS/dou-mcp', args: ['--profile', '/p/prod'] },
                    old: { command: '/Apps/DoU.app/Contents/MacOS/dou-mcp', args: ['--profile', '/p/prod'] },
                    work: { command: '/opt/homebrew/bin/dou', args: ['mcp', '--profile', '/p/work'] },
                },
            })
        );
        const { code, calls, err } = await run('/opt/homebrew/Cellar/dou/1.0.0/bin/dou');
        expect(code).toBe(0);
        expect(calls).toContainEqual(['claude', 'mcp', 'remove', '--scope', 'user', 'dou']);
        expect(calls.at(-1)).toEqual([
            'claude',
            'mcp',
            'add',
            '--scope',
            'user',
            'dou',
            '--',
            '/opt/homebrew/bin/dou',
            'mcp',
            '--profile',
            '/p/prod',
        ]);
        expect(err.slice(0, 3)).toEqual([
            'Other DoU registrations on this computer:',
            '  claude-code old → /p/prod (dou-mcp from the DoU app)',
            '  claude-code work → /p/work',
        ]);
    });

    it('refuses to register from a translocated app', async () => {
        const { code, calls } = await run('/private/var/folders/x/AppTranslocation/A/d/DoU.app/Contents/MacOS/dou');
        expect(code).toBe(1);
        expect(calls).toEqual([]);
    });
});
