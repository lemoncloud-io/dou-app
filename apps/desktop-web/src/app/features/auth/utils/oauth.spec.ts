import { beforeEach, describe, expect, it, vi } from 'vitest';

const configValues: Record<string, unknown> = {
    'net.socialOauth.endpoint': 'https://relay.example',
    'net.deeplink.desktopProtocol': 'chatic-dev',
    'net.deeplink.tauriProtocol': 'dou-tauri-dev',
};
vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        settings: { get: (key: string) => configValues[key] },
    })
);

import {
    buildAppDeeplink,
    buildAuthorizeUrl,
    buildCliLoopbackUrl,
    buildOAuthDeeplink,
    oauthProviderName,
    parseOAuthDeeplink,
} from './oauth';

describe('parseOAuthDeeplink', () => {
    it.each(['chatic', 'chatic-dev'])('parses a %s:// deeplink', scheme => {
        expect(parseOAuthDeeplink(`${scheme}://oauth?provider=google&code=abc`)).toEqual({
            provider: 'google',
            code: 'abc',
        });
    });

    it('accepts a trailing slash after the host', () => {
        expect(parseOAuthDeeplink('chatic://oauth/?provider=google&code=abc')).toEqual({
            provider: 'google',
            code: 'abc',
        });
    });

    it('carries a nonce when the deeplink has one', () => {
        expect(parseOAuthDeeplink('chatic://oauth?provider=google&code=abc&nonce=n1')).toEqual({
            provider: 'google',
            code: 'abc',
            nonce: 'n1',
        });
    });

    it('does not default a missing provider to google', () => {
        expect(parseOAuthDeeplink('chatic://oauth?code=abc')).toBeNull();
        expect(parseOAuthDeeplink('chatic://oauth?provider=&code=abc')).toBeNull();
    });

    it('rejects a provider the flow does not know', () => {
        expect(parseOAuthDeeplink('chatic://oauth?provider=evil&code=abc')).toBeNull();
    });

    it('rejects an empty or missing code', () => {
        expect(parseOAuthDeeplink('chatic://oauth?provider=google&code=')).toBeNull();
        expect(parseOAuthDeeplink('chatic://oauth?provider=google')).toBeNull();
        expect(parseOAuthDeeplink('chatic://oauth')).toBeNull();
    });

    it.each([
        'chatic://oauth.evil.example?provider=google&code=abc',
        'chatic://oauthx?provider=google&code=abc',
        'chatic://oauth@evil?provider=google&code=abc',
        'chatic://oauth:8080?provider=google&code=abc',
        'chatic://oauth/extra?provider=google&code=abc',
        'chatic://evil/oauth?provider=google&code=abc',
    ])('rejects %s', url => {
        expect(parseOAuthDeeplink(url)).toBeNull();
    });

    it('rejects other schemes and other deeplinks', () => {
        expect(parseOAuthDeeplink('https://oauth?provider=google&code=abc')).toBeNull();
        expect(parseOAuthDeeplink('chatic-open://oauth?provider=google&code=abc')).toBeNull();
        expect(parseOAuthDeeplink('chatic://room/1')).toBeNull();
        expect(parseOAuthDeeplink('not a url')).toBeNull();
        expect(parseOAuthDeeplink('')).toBeNull();
    });
});

describe('buildOAuthDeeplink', () => {
    it('round-trips through parseOAuthDeeplink on the configured channel scheme', () => {
        const url = buildOAuthDeeplink('google', 'a b&c', 'n1');

        expect(url.startsWith('chatic-dev://oauth?')).toBe(true);
        expect(parseOAuthDeeplink(url)).toEqual({ provider: 'google', code: 'a b&c', nonce: 'n1' });
    });

    it('carries the nonce it was given', () => {
        expect(new URL(buildOAuthDeeplink('google', 'abc', 'n1')).searchParams.get('nonce')).toBe('n1');
    });

    it('opens the Tauri scheme only for the tauri app name', () => {
        expect(buildOAuthDeeplink('google', 'abc', 'n1', 'tauri').startsWith('dou-tauri-dev://oauth?')).toBe(true);
        expect(buildOAuthDeeplink('google', 'abc', 'n1', 'evil').startsWith('chatic-dev://oauth?')).toBe(true);
        expect(buildOAuthDeeplink('google', 'abc', 'n1', null).startsWith('chatic-dev://oauth?')).toBe(true);
    });
});

describe('buildAppDeeplink', () => {
    it('opens the Tauri app only for the tauri app name', () => {
        expect(buildAppDeeplink('tauri')).toBe('dou-tauri-dev://open');
        expect(buildAppDeeplink('evil')).toBe('chatic-dev://open');
        expect(buildAppDeeplink(null)).toBe('chatic-dev://open');
        expect(buildAppDeeplink()).toBe('chatic-dev://open');
    });
});

describe('buildAuthorizeUrl', () => {
    beforeEach(() => {
        window.history.replaceState(null, '', '/');
    });

    const redirectOf = (url: string): string => new URL(url).searchParams.get('redirect') ?? '';

    it('returns to this origin hand-off page', () => {
        const url = buildAuthorizeUrl('google', 'n1');

        expect(url.startsWith('https://relay.example/oauth/google/authorize?redirect=')).toBe(true);
        expect(new URL(redirectOf(url)).pathname).toBe('/auth/oauth-response');
    });

    it('always carries the nonce on the redirect address', () => {
        expect(redirectOf(buildAuthorizeUrl('google', 'n1'))).toBe(
            `${window.location.origin}/auth/oauth-response?nonce=n1&provider=google`
        );
    });
});

describe('Apple sign-in', () => {
    beforeEach(() => {
        window.history.replaceState(null, '', '/');
    });

    it('accepts an apple deeplink', () => {
        expect(parseOAuthDeeplink('chatic://oauth?provider=apple&code=abc&nonce=n1')).toEqual({
            provider: 'apple',
            code: 'abc',
            nonce: 'n1',
        });
    });

    it('still rejects a provider name in another case', () => {
        expect(parseOAuthDeeplink('chatic://oauth?provider=APPLE&code=abc')).toBeNull();
    });

    it('sends the browser to the relay apple authorize page', () => {
        expect(
            buildAuthorizeUrl('apple', 'n1').startsWith('https://relay.example/oauth/apple/authorize?redirect=')
        ).toBe(true);
    });

    it('carries the provider on the hand-off address', () => {
        const redirect = new URL(new URL(buildAuthorizeUrl('apple', 'n1')).searchParams.get('redirect') ?? '');

        expect(redirect.searchParams.get('provider')).toBe('apple');
        expect(redirect.searchParams.get('nonce')).toBe('n1');
    });

    it('names each provider as its brand writes it', () => {
        expect(oauthProviderName('google')).toBe('Google');
        expect(oauthProviderName('apple')).toBe('Apple');
    });
});

describe('buildCliLoopbackUrl', () => {
    const good = { port: '53682', provider: 'google', code: 'abc', nonce: 'n1' };

    it('returns the code to the loopback address with the provider and the nonce', () => {
        const url = new URL(buildCliLoopbackUrl(good) ?? '');

        expect(url.protocol).toBe('http:');
        expect(url.hostname).toBe('127.0.0.1');
        expect(url.port).toBe('53682');
        expect(url.pathname).toBe('/oauth');
        expect(Object.fromEntries(url.searchParams)).toEqual({ provider: 'google', code: 'abc', nonce: 'n1' });
    });

    it('carries an Apple code', () => {
        expect(new URL(buildCliLoopbackUrl({ ...good, provider: 'apple' }) ?? '').searchParams.get('provider')).toBe(
            'apple'
        );
    });

    it('encodes a code and a nonce that carry URL syntax', () => {
        const url = new URL(buildCliLoopbackUrl({ ...good, code: 'a&b=c#d', nonce: 'n/1?x' }) ?? '');

        expect(url.host).toBe('127.0.0.1:53682');
        expect(url.searchParams.get('code')).toBe('a&b=c#d');
        expect(url.searchParams.get('nonce')).toBe('n/1?x');
    });

    it.each(['1024', '65535'])('accepts port %s at the edge of the range', port => {
        expect(new URL(buildCliLoopbackUrl({ ...good, port }) ?? '').port).toBe(port);
    });

    it('accepts an explicit loopback host', () => {
        expect(buildCliLoopbackUrl({ ...good, host: '127.0.0.1' })).not.toBeNull();
    });

    it.each([
        ['missing', null],
        ['empty', ''],
        ['below 1024', '1023'],
        ['zero', '0'],
        ['above 65535', '65536'],
        ['far too large', '9999999999'],
        ['negative', '-8080'],
        ['fractional', '8080.5'],
        ['exponent', '8e3'],
        ['hex', '0x1f90'],
        ['leading zero', '08080'],
        ['leading space', ' 8080'],
        ['trailing text', '8080abc'],
        ['carrying a host', '8080@evil.example'],
        ['carrying a path', '8080/x'],
    ])('refuses a port that is %s', (_label, port) => {
        expect(buildCliLoopbackUrl({ ...good, port })).toBeNull();
    });

    it.each(['localhost', 'evil.example', '0.0.0.0', '127.0.0.2', '[::1]', ''])('refuses host %j', host => {
        expect(buildCliLoopbackUrl({ ...good, host })).toBeNull();
    });

    it.each([null, '', 'evil', 'Google', 'constructor', '__proto__'])('refuses provider %j', provider => {
        expect(buildCliLoopbackUrl({ ...good, provider })).toBeNull();
    });

    it('refuses a missing code or nonce', () => {
        expect(buildCliLoopbackUrl({ ...good, code: '' })).toBeNull();
        expect(buildCliLoopbackUrl({ ...good, nonce: '' })).toBeNull();
    });
});
