import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export const LOOPBACK_HOST = '127.0.0.1';
export const LOOPBACK_PATH = '/oauth';

export type LoopbackEnded = 'expired' | 'aborted' | 'failed';

export type LoopbackResult = { code: string } | { ended: LoopbackEnded };

export interface LoopbackOptions {
    nonce: string;
    provider: string;
    timeoutMs: number;
    signal?: AbortSignal;
}

export interface LoopbackListener {
    port: number;
    result: Promise<LoopbackResult>;
}

const DONE_PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>DoU sign-in</title></head>
<body style="font-family: system-ui, sans-serif; margin: 3rem auto; max-width: 28rem; padding: 0 1rem; text-align: center">
<h1 style="font-size: 1.25rem">Sent to the terminal</h1>
<p>You can return to the terminal, which finishes the sign-in, and close this tab.</p>
</body>
</html>
`;

const SECURITY_HEADERS = {
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    Connection: 'close',
};

const codeOf = (request: IncomingMessage, { nonce, provider }: LoopbackOptions): string | null => {
    if (request.method !== 'GET' || !request.url) return null;
    const url = new URL(request.url, `http://${LOOPBACK_HOST}`);
    if (url.pathname !== LOOPBACK_PATH) return null;
    const code = url.searchParams.get('code');
    if (url.searchParams.get('nonce') !== nonce || url.searchParams.get('provider') !== provider) return null;
    return code ? code : null;
};

const refuse = (response: ServerResponse): void => {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
    response.end('This sign-in does not match the one the terminal is waiting for.\n');
};

export const listenForCode = (options: LoopbackOptions): Promise<LoopbackListener> =>
    new Promise((listening, failed) => {
        let settle: (result: LoopbackResult) => void = () => undefined;
        const result = new Promise<LoopbackResult>(resolve => {
            settle = resolve;
        });
        let finished = false;
        const server = createServer((request, response) => {
            const code = finished ? null : codeOf(request, options);
            if (code === null) return refuse(response);
            response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...SECURITY_HEADERS });
            response.end(DONE_PAGE);
            finish({ code });
        });
        const timer = setTimeout(() => finish({ ended: 'expired' }), options.timeoutMs);
        const aborted = (): void => finish({ ended: 'aborted' });
        const finish = (outcome: LoopbackResult): void => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            options.signal?.removeEventListener('abort', aborted);
            server.close();
            server.closeIdleConnections();
            settle(outcome);
        };
        server.once('error', error => {
            clearTimeout(timer);
            failed(error);
        });
        server.listen(0, LOOPBACK_HOST, () => {
            server.removeAllListeners('error');
            server.on('error', () => finish({ ended: 'failed' }));
            const { port } = server.address() as AddressInfo;
            if (options.signal?.aborted) aborted();
            else options.signal?.addEventListener('abort', aborted, { once: true });
            listening({ port, result });
        });
    });
