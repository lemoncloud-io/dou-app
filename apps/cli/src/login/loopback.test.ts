import { request } from 'node:http';

import { listenForCode, LOOPBACK_HOST } from './loopback';

const get = (port: number, path: string): Promise<{ status: number; body: string }> =>
    new Promise((resolve, reject) => {
        const sent = request({ host: LOOPBACK_HOST, port, path, method: 'GET' }, response => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', chunk => (body += chunk));
            response.on('end', () => resolve({ status: response.statusCode ?? 0, body }));
        });
        sent.on('error', reject);
        sent.end();
    });

const options = { nonce: 'n-123', provider: 'google', timeoutMs: 5_000 };

describe('listenForCode', () => {
    it('listens on 127.0.0.1 at a port the system assigns', async () => {
        const controller = new AbortController();
        const listener = await listenForCode({ ...options, signal: controller.signal });
        expect(listener.port).toBeGreaterThanOrEqual(1024);
        controller.abort();
        await expect(listener.result).resolves.toEqual({ ended: 'aborted' });
    });

    it('accepts one request with the nonce, the provider and a code, and answers with a page', async () => {
        const listener = await listenForCode(options);
        const answer = await get(listener.port, '/oauth?provider=google&code=c-1&nonce=n-123');
        expect(answer.status).toBe(200);
        expect(answer.body).toContain('return to the terminal');
        await expect(listener.result).resolves.toEqual({ code: 'c-1' });
        await expect(get(listener.port, '/oauth?provider=google&code=c-2&nonce=n-123')).rejects.toThrow();
    });

    it.each([
        ['a wrong nonce', '/oauth?provider=google&code=c&nonce=other'],
        ['no nonce', '/oauth?provider=google&code=c'],
        ['a wrong provider', '/oauth?provider=apple&code=c&nonce=n-123'],
        ['no provider', '/oauth?code=c&nonce=n-123'],
        ['no code', '/oauth?provider=google&nonce=n-123'],
        ['an empty code', '/oauth?provider=google&code=&nonce=n-123'],
        ['another path', '/other?provider=google&code=c&nonce=n-123'],
    ])('refuses %s with 400 and keeps waiting', async (_name, path) => {
        const listener = await listenForCode(options);
        const refused = await get(listener.port, path);
        expect(refused.status).toBe(400);
        const accepted = await get(listener.port, '/oauth?provider=google&code=late&nonce=n-123');
        expect(accepted.status).toBe(200);
        await expect(listener.result).resolves.toEqual({ code: 'late' });
    });

    it('refuses a method other than GET', async () => {
        const listener = await listenForCode(options);
        const status = await new Promise<number>((resolve, reject) => {
            const sent = request(
                {
                    host: LOOPBACK_HOST,
                    port: listener.port,
                    path: '/oauth?provider=google&code=c&nonce=n-123',
                    method: 'POST',
                },
                response => {
                    response.resume();
                    resolve(response.statusCode ?? 0);
                }
            );
            sent.on('error', reject);
            sent.end();
        });
        expect(status).toBe(400);
        await get(listener.port, '/oauth?provider=google&code=c&nonce=n-123');
        await expect(listener.result).resolves.toEqual({ code: 'c' });
    });

    it('ends as expired when nothing matching arrives in time, and stops listening', async () => {
        const listener = await listenForCode({ ...options, timeoutMs: 50 });
        await get(listener.port, '/oauth?provider=google&code=c&nonce=wrong');
        await expect(listener.result).resolves.toEqual({ ended: 'expired' });
        await expect(get(listener.port, '/oauth?provider=google&code=c&nonce=n-123')).rejects.toThrow();
    });

    it('ends at once when the signal is already aborted', async () => {
        const controller = new AbortController();
        controller.abort();
        const listener = await listenForCode({ ...options, signal: controller.signal });
        await expect(listener.result).resolves.toEqual({ ended: 'aborted' });
    });
});
