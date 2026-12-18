import type { ConnectEnv } from './claude';
import { codexState, connectCodex, disconnectCodex, parseCodexList, readCodex } from './codex';

const PROGRAM = ['/usr/bin/env', 'ELECTRON_RUN_AS_NODE=1', '/A/DoU', '/A/engine/main.mjs'];

const server = (name: string, profile: string, command = '/usr/bin/env') => ({
    name,
    enabled: true,
    transport: {
        type: 'stdio',
        command,
        args: command === '/usr/bin/env' ? [...PROGRAM.slice(1), 'mcp', '--profile', profile] : ['serve'],
    },
});

const codexEnv = (answer: (args: string[]) => { code: number; stdout?: string; stderr?: string }) => {
    const calls: string[][] = [];
    const env: ConnectEnv = {
        home: '/home/me',
        platform: 'darwin',
        exists: () => false,
        read: () => null,
        exec: async (file, args) => {
            calls.push([file, ...args]);
            const result = answer(args);
            return { code: result.code, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
        },
    };
    return { env, calls };
};

const listing = (servers: unknown[]) => (args: string[]) =>
    args[1] === 'list' ? { code: 0, stdout: JSON.stringify(servers) } : { code: 0 };

describe('codex list', () => {
    it('reads the name, command and args of each server and refuses another shape', () => {
        expect(parseCodexList(JSON.stringify([server('dou', '/p/prod')]))).toEqual([
            { name: 'dou', command: '/usr/bin/env', args: [...PROGRAM.slice(1), 'mcp', '--profile', '/p/prod'] },
        ]);
        expect(parseCodexList('[]')).toEqual([]);
        expect(parseCodexList('{"servers": []}')).toBeNull();
        expect(parseCodexList('Error: no config')).toBeNull();
    });

    it('reads a list it does not recognise as unreadable, skipping only servers that are not stdio', () => {
        expect(parseCodexList(JSON.stringify([{ name: 'dou-prod', config: { command: '/bin/dou' } }]))).toBeNull();
        expect(parseCodexList(JSON.stringify([{ name: 'dou-prod', transport: { type: 'stdio' } }]))).toBeNull();
        expect(parseCodexList(JSON.stringify([{ transport: { command: '/bin/dou', args: [] } }]))).toBeNull();
        expect(
            parseCodexList(JSON.stringify([{ name: 'x', transport: { command: '/bin/x', args: 'mcp' } }]))
        ).toBeNull();
        expect(
            parseCodexList(
                JSON.stringify([{ name: 'remote', transport: { type: 'streamable_http', url: 'https://x' } }])
            )
        ).toEqual([]);
    });

    it('tells a missing codex from one whose list failed or timed out', async () => {
        expect(await readCodex(codexEnv(() => ({ code: 127 })).env)).toEqual({ installed: false });
        expect(await readCodex(codexEnv(() => ({ code: 1 })).env)).toEqual({ installed: true, servers: null });
        expect(await readCodex(codexEnv(() => ({ code: 124 })).env)).toEqual({ installed: true, servers: null });
        expect(await readCodex(codexEnv(() => ({ code: 0, stdout: 'nope' })).env)).toEqual({
            installed: true,
            servers: null,
        });
    });

    it('says codex is not installed, unreadable, not registered, registered or different', async () => {
        const state = async (answer: Parameters<typeof codexEnv>[0]) =>
            codexState(await readCodex(codexEnv(answer).env), 'dou', '/p/prod', 'darwin');
        expect(await state(() => ({ code: 127 }))).toBe('not-installed');
        expect(await state(() => ({ code: 1 }))).toBe('unreadable');
        expect(await state(listing([]))).toBe('not-registered');
        expect(await state(listing([server('other', '/x', '/bin/other')]))).toBe('not-registered');
        expect(await state(listing([server('dou', '/p/prod')]))).toBe('registered');
        expect(await state(listing([server('dou', '/p/other')]))).toBe('different');
    });
});

describe('connecting codex', () => {
    const request = { stage: 'prod' as const, profile: '/p/prod', program: PROGRAM, replace: false };

    it('adds the same command line Claude Code gets', async () => {
        const { env, calls } = codexEnv(listing([]));
        expect(await connectCodex(env, request)).toEqual({ connected: 'codex', name: 'dou-prod' });
        expect(calls).toContainEqual([
            'codex',
            'mcp',
            'add',
            'dou-prod',
            '--',
            ...PROGRAM,
            'mcp',
            '--profile',
            '/p/prod',
        ]);
    });

    it('passes the variables a program starts with as --env', async () => {
        const { env, calls } = codexEnv(listing([]));
        await connectCodex(env, { ...request, program: ['ELECTRON_RUN_AS_NODE=1', 'C:\\DoU.exe', 'C:\\main.mjs'] });
        expect(calls).toContainEqual([
            'codex',
            'mcp',
            'add',
            'dou-prod',
            '--env',
            'ELECTRON_RUN_AS_NODE=1',
            '--',
            'C:\\DoU.exe',
            'C:\\main.mjs',
            'mcp',
            '--profile',
            '/p/prod',
        ]);
    });

    it('reports another profile under the same name as a conflict unless it is replaced', async () => {
        const { env, calls } = codexEnv(listing([server('dou-prod', '/p/other')]));
        expect(await connectCodex(env, request)).toMatchObject({ conflict: [{ where: 'codex', profile: '/p/other' }] });
        expect(calls.some(call => call[2] === 'add')).toBe(false);
        expect(await connectCodex(env, { ...request, replace: true })).toEqual({
            connected: 'codex',
            name: 'dou-prod',
        });
        expect(calls).toContainEqual(['codex', 'mcp', 'remove', 'dou-prod']);
    });

    it('refuses without codex, without a readable list, or when a server that is not DoU holds the name', async () => {
        expect(await connectCodex(codexEnv(() => ({ code: 127 })).env, request)).toEqual({
            failed: 'The codex command was not found.',
        });
        expect(await connectCodex(codexEnv(() => ({ code: 1 })).env, request)).toMatchObject({
            failed: expect.stringContaining('codex mcp list'),
        });
        const foreign = codexEnv(listing([server('dou-prod', '/x', '/bin/other')]));
        expect(await connectCodex(foreign.env, request)).toMatchObject({ failed: expect.stringContaining('dou-prod') });
        expect(foreign.calls.some(call => call[2] === 'add' || call[2] === 'remove')).toBe(false);
    });

    it("passes codex's own words when the add fails", async () => {
        const { env } = codexEnv(args =>
            args[1] === 'add' ? { code: 1, stderr: 'config is read-only\n' } : { code: 0, stdout: '[]' }
        );
        expect(await connectCodex(env, request)).toEqual({ failed: 'config is read-only' });
    });

    it('removes only the entries that run this profile', async () => {
        const { env, calls } = codexEnv(
            listing([
                server('dou-prod', '/p/prod'),
                server('dou-other', '/p/other'),
                server('tools', '/x', '/bin/tools'),
            ])
        );
        expect(await disconnectCodex(env, '/p/prod')).toEqual({ removed: ['codex:dou-prod'] });
        expect(calls.filter(call => call[2] === 'remove')).toEqual([['codex', 'mcp', 'remove', 'dou-prod']]);
    });

    it('says why a disconnect did not happen instead of reporting nothing removed', async () => {
        expect(await disconnectCodex(codexEnv(() => ({ code: 1 })).env, '/p/prod')).toMatchObject({
            failed: expect.stringContaining('codex mcp list'),
        });
        const stuck = codexEnv(args =>
            args[1] === 'list' ? { code: 0, stdout: JSON.stringify([server('dou-prod', '/p/prod')]) } : { code: 124 }
        );
        expect(await disconnectCodex(stuck.env, '/p/prod')).toEqual({
            failed: 'Codex kept dou-prod: codex mcp remove timed out after 15 s.',
        });
    });

    it('stops before adding when the old entry could not be removed', async () => {
        const { env, calls } = codexEnv(args =>
            args[1] === 'list'
                ? { code: 0, stdout: JSON.stringify([server('dou-prod', '/p/prod')]) }
                : { code: 1, stderr: 'permission denied\n' }
        );
        expect(await connectCodex(env, request)).toEqual({ failed: 'permission denied' });
        expect(calls.some(call => call[2] === 'add')).toBe(false);
    });

    it('says the old entry is gone when the add fails after removing it', async () => {
        const { env } = codexEnv(args => {
            if (args[1] === 'list') return { code: 0, stdout: JSON.stringify([server('dou-prod', '/p/prod')]) };
            return args[1] === 'remove' ? { code: 0 } : { code: 1, stderr: 'disk full\n' };
        });
        expect(await connectCodex(env, request)).toEqual({
            failed: 'disk full. The earlier dou-prod entry was already removed; connect again.',
        });
    });
});
