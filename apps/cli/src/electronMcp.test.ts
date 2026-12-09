import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';

import { electronMcpPipe } from './electronMcp';

const collect = (stream: PassThrough): (() => string) => {
    let text = '';
    stream.on('data', chunk => {
        text += String(chunk);
    });
    return () => text;
};

describe('electronMcpPipe', () => {
    let profile: string;
    let server: Server | null = null;
    beforeEach(() => {
        profile = mkdtempSync('/tmp/dou-emcp-');
    });
    afterEach(async () => {
        await new Promise<void>(resolve => (server ? server.close(() => resolve()) : resolve()));
        server = null;
        rmSync(profile, { recursive: true, force: true });
    });

    it('refuses arguments that are not mcp --profile <dir>', async () => {
        const errors: string[] = [];
        const code = await electronMcpPipe({
            argv: ['serve'],
            input: new PassThrough(),
            output: new PassThrough(),
            err: line => errors.push(line),
        });
        expect(code).toBe(2);
        expect(errors.join('\n')).toMatch(/mcp --profile/);
    });

    it('says to open DoU when no engine serves the profile', async () => {
        const errors: string[] = [];
        const code = await electronMcpPipe({
            argv: ['mcp', '--profile', profile],
            input: new PassThrough(),
            output: new PassThrough(),
            err: line => errors.push(line),
            waitMs: 0,
        });
        expect(code).toBe(1);
        expect(errors.join('\n')).toMatch(/Open the DoU app/);
    });

    it('pipes stdio to the engine socket of the profile', async () => {
        server = createServer(socket => socket.on('data', chunk => socket.write(String(chunk).toUpperCase())));
        await new Promise<void>(resolve => server?.listen(join(profile, 'mcp.sock'), resolve));
        const input = new PassThrough();
        const output = new PassThrough();
        const read = collect(output);
        const piped = electronMcpPipe({ argv: ['mcp', '--profile', profile], input, output, err: () => undefined });
        input.write('{"id":1}\n');
        await new Promise(resolve => setTimeout(resolve, 100));
        input.end();
        await piped;
        expect(read()).toBe('{"ID":1}\n');
    });
});
