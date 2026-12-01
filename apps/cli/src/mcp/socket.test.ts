import { MAX_SOCKET_PATH_BYTES, listenMcp, socketPathProblem } from './socket';

const posix = process.platform === 'win32' ? describe.skip : describe;

posix('the MCP socket path', () => {
    it('accepts a path within the limit and explains one over it', () => {
        expect(socketPathProblem('/Users/x/.dou/prod/mcp.sock')).toBeNull();
        const long = `/${'a'.repeat(MAX_SOCKET_PATH_BYTES)}/mcp.sock`;
        expect(socketPathProblem(long)).toContain('Use a shorter --profile.');
    });

    it('refuses to serve a profile whose socket path is too long, before opening anything', async () => {
        const profile = `/${'p'.repeat(MAX_SOCKET_PATH_BYTES)}`;
        await expect(listenMcp(profile, async () => undefined)).rejects.toThrow('longer than a socket path may be');
    });
});
