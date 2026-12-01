import { request } from 'node:http';

import { authorizeUrl, browserCommand, googleLogin, handoffOrigin, relayOrigin } from './google';
import type { GoogleLoginDeps } from './google';

const visit = (url: string): Promise<number> =>
    new Promise((resolve, reject) => {
        const sent = request(url, response => {
            response.resume();
            resolve(response.statusCode ?? 0);
        });
        sent.on('error', reject);
        sent.end();
    });

const loopbackOf = (authorize: string, code: string, nonce?: string): string => {
    const handoff = new URL(new URL(authorize).searchParams.get('redirect') ?? '');
    const port = handoff.searchParams.get('port');
    const params = new URLSearchParams({
        provider: 'google',
        code,
        nonce: nonce ?? handoff.searchParams.get('nonce') ?? '',
    });
    return `http://127.0.0.1:${port}/oauth?${params.toString()}`;
};

const harness = (overrides: Partial<GoogleLoginDeps> = {}) => {
    const out: string[] = [];
    const err: string[] = [];
    const opened: string[] = [];
    const deps: GoogleLoginDeps = {
        open: jest.fn(async (url: string) => {
            opened.push(url);
            return true;
        }),
        signedIn: () => false,
        discard: jest.fn(async () => undefined),
        prepare: jest.fn(async () => undefined),
        exchange: jest.fn(async () => undefined),
        nonce: () => 'nonce-1',
        timeoutMs: 5_000,
        ...overrides,
    };
    const context = (json: boolean, signal = new AbortController().signal) => ({
        io: { out: (line: string) => out.push(line), err: (line: string) => err.push(line) },
        signal,
        stage: 'dev' as const,
        env: { VITE_SOCIAL_OAUTH_ENDPOINT: 'https://relay.example' },
        json,
    });
    return { out, err, opened, deps, context };
};

const waitFor = async (check: () => boolean): Promise<void> => {
    for (let tries = 0; tries < 200 && !check(); tries += 1) await new Promise(resolve => setTimeout(resolve, 5));
};

describe('authorizeUrl', () => {
    it('sends the browser to the relay with the hand-off page, the nonce, app=cli and the port', () => {
        const url = new URL(
            authorizeUrl('https://relay.example/x/', 'https://handoff.example/y?z=1', 'n1', 4321) ?? ''
        );
        expect(url.origin + url.pathname).toBe('https://relay.example/x/oauth/google/authorize');
        const redirect = new URL(url.searchParams.get('redirect') ?? '');
        expect(redirect.origin + redirect.pathname).toBe('https://handoff.example/auth/oauth-response');
        expect(Object.fromEntries(redirect.searchParams)).toEqual({
            nonce: 'n1',
            provider: 'google',
            app: 'cli',
            port: '4321',
        });
    });

    it('refuses an address that is not http or https', () => {
        expect(authorizeUrl('file:///relay', 'https://h.example', 'n', 4321)).toBeNull();
        expect(authorizeUrl('https://relay.example', 'javascript:alert(1)', 'n', 4321)).toBeNull();
        expect(authorizeUrl('not a url', 'https://h.example', 'n', 4321)).toBeNull();
    });

    it('picks the hand-off page by stage unless DOU_HANDOFF_URL names one', () => {
        expect(handoffOrigin('prod', {})).toBe('https://desktop.dou.chatic.io');
        expect(handoffOrigin('dev', {})).toBe('https://desktop.dou-dev.chatic.io');
        expect(handoffOrigin('prod', { DOU_HANDOFF_URL: 'http://localhost:5173' })).toBe('http://localhost:5173');
        expect(relayOrigin({})).toBe('https://oauth2.eureka.codes');
    });
});

describe('browserCommand', () => {
    it('opens the address as one argument, never through a shell', () => {
        const url = 'https://relay.example/a?b=1&c=2';
        expect(browserCommand('darwin', url)).toEqual(['open', [url]]);
        expect(browserCommand('linux', url)).toEqual(['xdg-open', [url]]);
        expect(browserCommand('win32', url)).toEqual(['rundll32', ['url.dll,FileProtocolHandler', url]]);
    });
});

describe('googleLogin', () => {
    it('prints the open event, takes the code from the browser and exchanges it', async () => {
        const h = harness();
        const running = googleLogin(h.context(true), h.deps);
        await waitFor(() => h.opened.length > 0);
        expect(h.deps.prepare).toHaveBeenCalled();
        expect(JSON.parse(h.out[0])).toEqual({ event: 'open', url: h.opened[0] });
        await expect(visit(loopbackOf(h.opened[0], 'c-1', 'stolen'))).resolves.toBe(400);
        await expect(visit(loopbackOf(h.opened[0], 'c-1'))).resolves.toBe(200);
        await expect(running).resolves.toBe(0);
        expect(h.deps.exchange).toHaveBeenCalledWith('c-1');
        expect(JSON.parse(h.out[1])).toEqual({ event: 'done' });
    });

    it('in a terminal prints the address and tells the person to press the button', async () => {
        const h = harness({ open: jest.fn(async () => false) });
        const running = googleLogin(h.context(false), h.deps);
        await waitFor(() => h.err.length >= 4);
        expect(h.err[0]).toBe('Open this address in a browser to sign in:');
        expect(h.err[1]).toMatch(/^https:\/\/relay\.example\/oauth\/google\/authorize\?redirect=/);
        expect(h.err[2]).toContain('press its button');
        await visit(loopbackOf(h.err[1], 'c-2'));
        await expect(running).resolves.toBe(0);
        expect(h.err.at(-1)).toBe('Signed in with Google.');
        expect(h.out).toEqual([]);
    });

    it('ends as expired after the deadline', async () => {
        const h = harness({ timeoutMs: 30 });
        await expect(googleLogin(h.context(true), h.deps)).resolves.toBe(1);
        expect(JSON.parse(h.out[1])).toEqual({ event: 'ended', reason: 'expired' });
        expect(h.deps.exchange).not.toHaveBeenCalled();
        expect(h.deps.discard).toHaveBeenCalledTimes(1);
    });

    it('ends as failed when the exchange is refused', async () => {
        const h = harness({ exchange: jest.fn(async () => Promise.reject(new Error('403'))) });
        const running = googleLogin(h.context(false), h.deps);
        await waitFor(() => h.opened.length > 0);
        await visit(loopbackOf(h.opened[0], 'c-3'));
        await expect(running).resolves.toBe(1);
        expect(h.err.at(-1)).toBe('Sign-in failed: the code from the browser was not accepted. (403)');
        expect(h.deps.discard).toHaveBeenCalledTimes(1);
    });

    it('exits 130 when aborted while waiting', async () => {
        const h = harness();
        const controller = new AbortController();
        const running = googleLogin(h.context(true, controller.signal), h.deps);
        await waitFor(() => h.opened.length > 0);
        controller.abort();
        await expect(running).resolves.toBe(130);
        expect(JSON.parse(h.out[1])).toEqual({ event: 'ended', reason: 'aborted' });
    });

    it('opens nothing when the device session cannot be made', async () => {
        const h = harness({ prepare: jest.fn(async () => Promise.reject(new Error('offline'))) });
        await expect(googleLogin(h.context(true), h.deps)).resolves.toBe(1);
        expect(h.opened).toEqual([]);
        expect(JSON.parse(h.out[0])).toEqual({ event: 'ended', reason: 'failed' });
    });

    it('exits 2 without listening when the relay address is unusable', async () => {
        const h = harness();
        const context = { ...h.context(false), env: { VITE_SOCIAL_OAUTH_ENDPOINT: 'ftp://relay' } };
        await expect(googleLogin(context, h.deps)).resolves.toBe(2);
        expect(h.deps.prepare).not.toHaveBeenCalled();
    });

    it('refuses a profile that is already signed in, without touching its session', async () => {
        const h = harness({ signedIn: () => true });
        await expect(googleLogin(h.context(true), h.deps)).resolves.toBe(2);
        expect(JSON.parse(h.out[0])).toEqual({ event: 'ended', reason: 'signed-in' });
        expect(h.deps.prepare).not.toHaveBeenCalled();
        expect(h.deps.discard).not.toHaveBeenCalled();
        expect(h.opened).toEqual([]);
    });

    it('opens nothing when interrupted while the device session is made', async () => {
        const controller = new AbortController();
        const h = harness({
            prepare: jest.fn(async () => {
                controller.abort();
            }),
        });
        await expect(googleLogin(h.context(true, controller.signal), h.deps)).resolves.toBe(130);
        expect(h.opened).toEqual([]);
        expect(h.deps.discard).toHaveBeenCalledTimes(1);
    });

    it('keeps the session it signed in with', async () => {
        const h = harness();
        const running = googleLogin(h.context(true), h.deps);
        await waitFor(() => h.opened.length > 0);
        await visit(loopbackOf(h.opened[0], 'c-4'));
        await expect(running).resolves.toBe(0);
        expect(h.deps.discard).not.toHaveBeenCalled();
    });
});
