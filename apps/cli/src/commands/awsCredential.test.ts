import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import type { Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defaultSettings } from '@chatic/agent-tools';

import { createGrantKeys } from '../aws/grantKeys';
import { SEAL_VECTOR, fakeGrantRelay, httpError } from '../aws/testing/sealVector';
import type { Boot } from '../boot';
import { runCli } from '../cli';
import { NOT_IN_PROFILE_MESSAGE, cloudGrantMethods } from '../mcp/cloudGrantTools';
import { endpointFile } from '../mcp/paths';
import { createMcpHandler } from '../mcp/server';
import { listenMcp } from '../mcp/socket';
import { awsCredentialCommand } from './awsCredential';

const NOW = 1_800_000_000_000;
const SECRETS = Object.values(SEAL_VECTOR.plain);

let profile: string;
let close: (() => Promise<void>) | undefined;

beforeEach(() => {
    profile = mkdtempSync(join(tmpdir(), 'dou-awscred-'));
});

afterEach(async () => {
    await close?.();
    close = undefined;
    rmSync(profile, { recursive: true, force: true });
});

const capture = () => {
    const out: string[] = [];
    const err: string[] = [];
    return { io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) }, out, err };
};

const serveEngine = async (fail?: Error, profileGrant = 'g1') => {
    const relay = fakeGrantRelay({ now: () => NOW });
    if (fail) relay.fail(fail);
    const keys = createGrantKeys({ receive: relay.receive, now: () => NOW });
    const handler = createMcpHandler({
        tools: [],
        name: 'dou',
        version: '0',
        methods: cloudGrantMethods({
            keys,
            getSettings: () => ({ ...defaultSettings(), tier: 'write' }),
            profiles: { grantOf: async cloudId => (cloudId === '1000001' ? profileGrant : undefined) },
        }),
    });
    const listener = await listenMcp(profile, handler);
    close = () => listener.close();
    return relay;
};

const serveRaw = async (reply: (line: string) => string | null): Promise<Server> => {
    const server = createServer(socket => {
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string) => {
            const answer = reply(chunk.trim());
            if (answer !== null) socket.write(answer);
        });
    });
    await new Promise<void>(resolve => server.listen(endpointFile(profile, 'mcp'), resolve));
    close = () => new Promise(resolve => server.close(() => resolve()));
    return server;
};

const noBoot: Boot = async () => {
    throw new Error('aws-credential must not boot the runtime');
};

describe('dou aws-credential', () => {
    it('prints only the credential_process JSON line on stdout', async () => {
        const relay = await serveEngine(undefined, 'g7k2m9qx4btc');
        const { io, out, err } = capture();
        const code = await runCli(
            ['--profile', profile, 'aws-credential', '--cloud', '1000001', '--grant', 'g7k2m9qx4btc'],
            { boot: noBoot, io }
        );
        expect(code).toBe(0);
        expect(err).toEqual([]);
        expect(out).toHaveLength(1);
        expect(JSON.parse(out[0] ?? '')).toEqual({
            Version: 1,
            AccessKeyId: SEAL_VECTOR.plain.accessKeyId,
            SecretAccessKey: SEAL_VECTOR.plain.secretAccessKey,
            SessionToken: SEAL_VECTOR.plain.sessionToken,
            Expiration: new Date(NOW + 3600_000).toISOString(),
        });
        expect(relay.calls.map(call => [call.cloudId, call.grantId])).toEqual([['1000001', 'g7k2m9qx4btc']]);
    });

    it.each([
        [
            httpError(403, 'grant revoked'),
            "This DoU access key was revoked or expired. Ask the cloud's owner for a new one.",
        ],
        [httpError(403, 'grant disabled'), 'Access keys are turned off for this cloud.'],
        [httpError(429, 'grant rate limited'), 'Too many key requests. Try again later.'],
        [httpError(502, 'sts failed'), 'AWS did not issue a key. Try again.'],
        [httpError(401, 'unauthorized'), 'Sign in again: dou login'],
    ])('ends 1 with one stderr line and no stdout when the engine refuses: %s', async (failure, line) => {
        await serveEngine(failure);
        const { io, out, err } = capture();
        const code = await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1' });
        expect([code, out, err]).toEqual([1, [], [line]]);
    });

    it.each([
        ['another key of the same cloud', '1000001', 'g2'],
        ['a cloud with no DoU profile', '1000002', 'g1'],
    ])('gives no key for %s and asks the relay nothing', async (_case, cloudId, grantId) => {
        const relay = await serveEngine();
        const { io, out, err } = capture();
        const code = await awsCredentialCommand({ io, profile, cloudId, grantId });
        expect([code, out, err]).toEqual([1, [], [NOT_IN_PROFILE_MESSAGE]]);
        expect(relay.calls).toEqual([]);
    });

    it('ends 1 with the open failure when the box cannot be opened', async () => {
        await serveRaw(
            () =>
                JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    error: { code: -32000, message: 'The key could not be opened.', data: { code: 'seal_failed' } },
                }) + '\n'
        );
        const { io, out, err } = capture();
        expect(await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1' })).toBe(1);
        expect([out, err]).toEqual([[], ['The key could not be opened.']]);
    });

    it('ends 1 with the dou start hint when no engine runs', async () => {
        const { io, out, err } = capture();
        expect(await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1' })).toBe(1);
        expect(out).toEqual([]);
        expect(err).toEqual([`DoU is not running for ${profile}. Run: dou start`]);
    });

    it('skips channel notices and reads the answer with id 1', async () => {
        await serveRaw(
            () =>
                `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/claude/channel', params: {} })}\n` +
                `${JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    result: {
                        Version: 1,
                        AccessKeyId: 'a',
                        SecretAccessKey: 'b',
                        SessionToken: 'c',
                        Expiration: 'd',
                        extra: 1,
                    },
                })}\n`
        );
        const { io, out } = capture();
        expect(await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1' })).toBe(0);
        expect(out).toEqual([
            '{"Version":1,"AccessKeyId":"a","SecretAccessKey":"b","SessionToken":"c","Expiration":"d"}',
        ]);
    });

    it('tells an old engine apart from a refusal', async () => {
        await serveRaw(
            () => `${JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32601, message: 'unknown method' } })}\n`
        );
        const { io, err } = capture();
        expect(await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1' })).toBe(1);
        expect(err).toEqual(['This DoU engine cannot give AWS keys yet. Update DoU, then run: dou start']);
    });

    it('ends 1 when the engine does not answer in time', async () => {
        await serveRaw(() => null);
        const { io, out, err } = capture();
        expect(await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1', timeoutMs: 50 })).toBe(1);
        expect([out, err]).toEqual([[], ['DoU did not answer in time. Try again.']]);
    });

    it('refuses an answer that is not a key', async () => {
        await serveRaw(() => `${JSON.stringify({ jsonrpc: '2.0', id: 1, result: { Version: 1 } })}\n`);
        const { io, out } = capture();
        expect(await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1' })).toBe(1);
        expect(out).toEqual([]);
    });

    it.each([
        [['aws-credential', '--cloud', '1000001']],
        [['aws-credential', '--grant', 'g1']],
        [['aws-credential', '--cloud', '1000001', '--grant', 'g1', '--env-file', 'x']],
        [['aws-credential', '--cloud', '1000001', '--grant', 'g1', 'extra']],
        [['aws-credential', '--cloud', '1000001', '--grant', 'g1', '--nope']],
        [['aws-credential', '--cloud', '1000001', '--grant', 'g1', '--json']],
        [['aws-credential', '--cloud', '../x', '--grant', 'g1']],
    ])('ends 2 for wrong arguments: %j', async argv => {
        const { io, out, err } = capture();
        expect(await runCli(['--profile', profile, ...argv], { boot: noBoot, io })).toBe(2);
        expect(out).toEqual([]);
        expect(err.join('\n')).toMatch(/usage: dou/);
    });

    it('keeps key values out of stderr on every failure', async () => {
        await serveEngine(httpError(403, 'grant expired'));
        const { io, err } = capture();
        await awsCredentialCommand({ io, profile, cloudId: '1000001', grantId: 'g1' });
        for (const secret of SECRETS) expect(err.join('\n')).not.toContain(secret);
    });
});
