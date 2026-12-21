import type { Socket } from 'node:net';

import { AWS_CREDENTIAL_METHOD, isGrantId } from '../aws/credentialIds';
import type { CliIo } from '../cli';
import { reachMcp } from '../mcp/pipe';

export const AWS_CREDENTIAL_TIMEOUT_MS = 30_000;
export const AWS_CREDENTIAL_USAGE =
    'usage: dou aws-credential --cloud <cloud id> --grant <key id> [--profile <dir>] [--dev]';

const OLD_ENGINE = 'This DoU engine cannot give AWS keys yet. Update DoU, then run: dou start';
const NO_ANSWER = 'DoU did not answer in time. Try again.';
const BAD_ANSWER = 'DoU gave an answer that is not an AWS key.';
const MAX_ERROR_CHARS = 300;

export interface AwsCredentialOptions {
    io: CliIo;
    profile: string;
    cloudId: string | undefined;
    grantId: string | undefined;
    timeoutMs?: number;
}

type Answer = { result: unknown } | { error: { code?: unknown; message?: unknown } } | { failed: string };

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const askOnce = (socket: Socket, line: string, timeoutMs: number): Promise<Answer> =>
    new Promise(resolve => {
        let buffer = '';
        let done = false;
        const finish = (answer: Answer): void => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            socket.destroy();
            resolve(answer);
        };
        const timer = setTimeout(() => finish({ failed: NO_ANSWER }), timeoutMs);
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string) => {
            buffer += chunk;
            let end = buffer.indexOf('\n');
            while (end >= 0) {
                const raw = buffer.slice(0, end);
                buffer = buffer.slice(end + 1);
                end = buffer.indexOf('\n');
                let message: unknown;
                try {
                    message = JSON.parse(raw);
                } catch {
                    continue;
                }
                if (!isRecord(message) || message['id'] !== 1) continue;
                if (isRecord(message['error'])) finish({ error: message['error'] });
                else finish({ result: message['result'] });
            }
        });
        socket.once('error', () => finish({ failed: NO_ANSWER }));
        socket.once('close', () => finish({ failed: NO_ANSWER }));
        socket.write(`${line}\n`);
    });

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, MAX_ERROR_CHARS);

const errorLine = ({ code, message }: { code?: unknown; message?: unknown }): string => {
    if (code === -32601) return OLD_ENGINE;
    return typeof message === 'string' && message.trim() ? oneLine(message) : 'DoU could not give an AWS key.';
};

const credentialLine = (result: unknown): string | null => {
    if (!isRecord(result) || result['Version'] !== 1) return null;
    const fields = ['AccessKeyId', 'SecretAccessKey', 'SessionToken', 'Expiration'] as const;
    if (fields.some(field => typeof result[field] !== 'string' || !result[field])) return null;
    return JSON.stringify({
        Version: 1,
        AccessKeyId: result['AccessKeyId'],
        SecretAccessKey: result['SecretAccessKey'],
        SessionToken: result['SessionToken'],
        Expiration: result['Expiration'],
    });
};

export const awsCredentialCommand = async ({
    io,
    profile,
    cloudId,
    grantId,
    timeoutMs = AWS_CREDENTIAL_TIMEOUT_MS,
}: AwsCredentialOptions): Promise<number> => {
    if (!isGrantId(cloudId) || !isGrantId(grantId)) {
        io.err(`aws-credential needs --cloud and --grant\n${AWS_CREDENTIAL_USAGE}`);
        return 2;
    }
    const reach = await reachMcp(profile, 0);
    if ('failed' in reach) {
        io.err(reach.failed);
        return 1;
    }
    const request = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: AWS_CREDENTIAL_METHOD,
        params: { cloudId, grantId },
    });
    const answer = await askOnce(reach.socket, request, timeoutMs);
    if ('failed' in answer) {
        io.err(answer.failed);
        return 1;
    }
    if ('error' in answer) {
        io.err(errorLine(answer.error));
        return 1;
    }
    const line = credentialLine(answer.result);
    if (!line) {
        io.err(BAD_ANSWER);
        return 1;
    }
    io.out(line);
    return 0;
};
