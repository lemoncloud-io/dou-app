import { existsSync } from 'node:fs';
import type { Readable, Writable } from 'node:stream';

import { mcpArgs } from './commands/mcp';
import { endpointFile } from './mcp/paths';
import { bridgeMcp, PIPE_WAIT_MS, reachMcp } from './mcp/pipe';

export interface ElectronMcpPipeOptions {
    argv: string[];
    input: Readable;
    output: Writable;
    err: (line: string) => void;
    waitMs?: number;
}

export const electronMcpPipe = async ({
    argv,
    input,
    output,
    err,
    waitMs = PIPE_WAIT_MS,
}: ElectronMcpPipeOptions): Promise<number> => {
    const pipe = mcpArgs(argv);
    if (!pipe) {
        err('usage: mcp --profile <the DoU app engine folder> [--dev]');
        return 2;
    }
    const reached = await reachMcp(pipe.profile, waitMs);
    if ('socket' in reached) return bridgeMcp(reached.socket, input, output);
    const file = endpointFile(pipe.profile, 'mcp');
    const why = existsSync(file) ? 'the socket does not answer' : 'there is no socket';
    err(`DoU is not serving MCP at ${file} (${why}). Open the DoU app and sign in, then try again.`);
    return 1;
};
