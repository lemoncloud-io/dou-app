import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';

import {
    claudeAddCommand,
    claudeTrayItems,
    engineEndpoint,
    engineEndpointFile,
    engineEnv,
    engineMcpProgram,
    engineRequest,
} from './mcp';

describe('engine MCP for Claude', () => {
    let dir: string;
    let server: Server | null = null;
    beforeEach(() => {
        dir = mkdtempSync('/tmp/dou-mcp-');
    });
    afterEach(async () => {
        await new Promise<void>(resolve => (server ? server.close(() => resolve()) : resolve()));
        server = null;
        rmSync(dir, { recursive: true, force: true });
    });

    const serve = (answer: (request: { id: number; method: string; params: unknown }) => unknown) =>
        new Promise<string>(resolve => {
            const path = join(dir, 'mcp.sock');
            server = createServer(socket =>
                socket.on('data', chunk => {
                    const request = JSON.parse(String(chunk).trim());
                    socket.write(
                        `${JSON.stringify({ jsonrpc: '2.0', id: request.id, ...(answer(request) as object) })}\n`
                    );
                })
            );
            server.listen(path, () => resolve(path));
        });

    it('runs the bundled pipe with the app binary as Node', () => {
        expect(engineMcpProgram('/A/DoU.app/Contents/MacOS/DoU', '/A/engine/main.mjs')).toEqual([
            '/usr/bin/env',
            'ELECTRON_RUN_AS_NODE=1',
            '/A/DoU.app/Contents/MacOS/DoU',
            '/A/engine/main.mjs',
        ]);
    });

    it('runs it on Windows with the variable as an assignment, since Windows has no /usr/bin/env', () => {
        expect(engineMcpProgram('C:\\DoU\\DoU.exe', 'C:\\DoU\\resources\\engine\\main.mjs', 'win32')).toEqual([
            'ELECTRON_RUN_AS_NODE=1',
            'C:\\DoU\\DoU.exe',
            'C:\\DoU\\resources\\engine\\main.mjs',
        ]);
    });

    it('reaches the engine on Windows through the pipe name it wrote', () => {
        expect(engineEndpointFile('/p', 'darwin')).toBe(join('/p', 'mcp.sock'));
        expect(engineEndpointFile('/p', 'win32')).toBe(join('/p', 'mcp.pipe'));
        expect(engineEndpoint('/p/mcp.sock', 'darwin')).toBe('/p/mcp.sock');
        const file = join(dir, 'mcp.pipe');
        expect(engineEndpoint(file, 'win32')).toBeNull();
        writeFileSync(file, '\\\\.\\pipe\\dou-mcp-1\n');
        expect(engineEndpoint(file, 'win32')).toBe('\\\\.\\pipe\\dou-mcp-1');
    });

    it('puts the engine environment into the copied command', () => {
        expect(
            claudeAddCommand('dou-desktop', ['C:\\DoU.exe', 'mcp'], engineEnv({ ELECTRON_RUN_AS_NODE: '1', n: 2 }))
        ).toBe("claude mcp add --scope user dou-desktop -e ELECTRON_RUN_AS_NODE=1 -- 'C:\\DoU.exe' mcp");
        expect(engineEnv(undefined)).toEqual({});
    });

    it('quotes every argument a shell would split', () => {
        expect(claudeAddCommand('dou-dev', ['/usr/bin/env', "/Library/Application Support/it's/main.mjs", 'mcp'])).toBe(
            "claude mcp add --scope user dou-dev -- /usr/bin/env '/Library/Application Support/it'\\''s/main.mjs' mcp"
        );
    });

    it('asks the engine one method and answers its result or its error', async () => {
        const path = await serve(request =>
            request.method === 'dou/register/list'
                ? { result: { name: 'dou' } }
                : { error: { code: -32000, message: 'nope' } }
        );
        await expect(engineRequest(path, 'dou/register/list', {})).resolves.toEqual({ name: 'dou' });
        await expect(engineRequest(path, 'dou/other', {})).rejects.toThrow('nope');
    });

    it('says the engine is not running when nothing serves the socket', async () => {
        await expect(engineRequest(join(dir, 'mcp.sock'), 'dou/register/list', {})).rejects.toThrow(/not running/);
    });

    it('connects Claude Code, asking before it replaces another profile, and copies the command', async () => {
        const asked: unknown[] = [];
        const told: string[] = [];
        const copied: string[] = [];
        const request = jest.fn(async (_path: string, method: string, params: unknown) => {
            if (method === 'dou/register/list') return { name: 'dou-dev', argv: ['/usr/bin/env', 'mcp'] };
            return (params as { replace?: boolean }).replace
                ? { connected: 'claude-code', name: 'dou-dev' }
                : { conflict: ['/other'] };
        });
        const [connect, copy] = claudeTrayItems({
            socketPath: '/s',
            request,
            ask: async message => {
                asked.push(message);
                return true;
            },
            tell: message => told.push(message),
            copy: text => copied.push(text),
        });
        await (connect.click as unknown as () => Promise<void>)();
        expect(request).toHaveBeenCalledWith('/s', 'dou/register/add', { target: 'claude-code', replace: true });
        expect(asked).toHaveLength(1);
        expect(told.at(-1)).toMatch(/dou-dev/);
        await (copy.click as unknown as () => Promise<void>)();
        expect(copied).toEqual(['claude mcp add --scope user dou-dev -- /usr/bin/env mcp']);
    });

    it('reads an answer split across chunks and skips lines that are not its answer', async () => {
        const path = join(dir, 'mcp.sock');
        server = createServer(socket =>
            socket.once('data', () => {
                socket.write('not json\n{"jsonrpc":"2.0","id":7,"result":1}\n{"jsonrpc":"2.0","id":1,"res');
                setTimeout(() => socket.write('ult":{"ok":"é"}}\n'), 20);
            })
        );
        await new Promise<void>(resolve => server?.listen(path, resolve));
        await expect(engineRequest(path, 'dou/x', {})).resolves.toEqual({ ok: 'é' });
    });

    it('fails when the socket closes before it answers, or streams more than an answer can be', async () => {
        const path = join(dir, 'mcp.sock');
        let mode: 'close' | 'flood' = 'close';
        server = createServer(socket => {
            socket.on('error', () => undefined);
            socket.once('data', () => (mode === 'close' ? socket.end() : socket.write('x'.repeat(2 * 1024 * 1024))));
        });
        await new Promise<void>(resolve => server?.listen(path, resolve));
        await expect(engineRequest(path, 'dou/x', {})).rejects.toThrow(/closed the connection/);
        mode = 'flood';
        await expect(engineRequest(path, 'dou/x', {})).rejects.toThrow(/more than it should/);
    });

    it('leaves the other profile registered when the person cancels, and runs one action at a time', async () => {
        const told: string[] = [];
        const request = jest.fn(async () => ({ conflict: ['/other'] }));
        const [connect] = claudeTrayItems({
            socketPath: '/s',
            request,
            ask: async () => false,
            tell: message => told.push(message),
            copy: () => undefined,
        });
        const click = connect.click as unknown as () => Promise<void>;
        await Promise.all([click(), click()]);
        expect(request).toHaveBeenCalledTimes(1);
        expect(request).not.toHaveBeenCalledWith('/s', 'dou/register/add', { target: 'claude-code', replace: true });
        expect(told).toEqual([]);
    });
    it("keeps the engine's error code for the caller", async () => {
        const path = await serve(request =>
            request.method === 'dou/settings/set'
                ? {
                      error: {
                          code: -32000,
                          message: 'tier must be one of off, read, write, full',
                          data: { code: 'bad_params' },
                      },
                  }
                : { error: { code: -32601, message: `unknown method ${request.method}` } }
        );
        await expect(engineRequest(path, 'dou/settings/set', {})).rejects.toMatchObject({
            code: 'bad_params',
            message: 'tier must be one of off, read, write, full',
        });
        await expect(engineRequest(path, 'dou/nope', {})).rejects.toMatchObject({ code: 'unknown_method' });
        await expect(engineRequest(join(dir, 'missing.sock'), 'dou/status', {})).rejects.toMatchObject({
            code: 'not_running',
        });
    });

    it('reports an engine that closed before it answered as not running', async () => {
        const path = await new Promise<string>(resolve => {
            const socketPath = join(dir, 'close.sock');
            server = createServer(socket => socket.on('data', () => socket.end()));
            server.listen(socketPath, () => resolve(socketPath));
        });
        await expect(engineRequest(path, 'dou/status', {})).rejects.toMatchObject({ code: 'not_running' });
    });
});
