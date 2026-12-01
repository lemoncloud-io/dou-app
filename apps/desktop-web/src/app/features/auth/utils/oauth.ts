import { runtime } from '@chatic/runtime-react';

const protocolScheme = (app?: string | null): string =>
    app === 'tauri'
        ? (runtime.settings.get<string>('net.deeplink.tauriProtocol') ?? 'dou-tauri')
        : (runtime.settings.get<string>('net.deeplink.desktopProtocol') ?? 'chatic');

export const isSocialLoginEnabled = (): boolean => runtime.settings.get<boolean>('feature.auth.socialLogin') !== false;
const OAUTH_DEEPLINK_SCHEMES = ['chatic:', 'chatic-dev:'];
const OAUTH_DEEPLINK_HOST = 'oauth';

const PROVIDER_NAMES = { google: 'Google', apple: 'Apple' } as const;

export type OAuthProvider = keyof typeof PROVIDER_NAMES;

const isOAuthProvider = (provider: string): provider is OAuthProvider =>
    Object.prototype.hasOwnProperty.call(PROVIDER_NAMES, provider);

export const oauthProviderName = (provider: string): string =>
    isOAuthProvider(provider) ? PROVIDER_NAMES[provider] : provider;

const socialOauthEndpoint = (): string => runtime.settings.get<string>('net.socialOauth.endpoint') ?? '';

export const buildAuthorizeUrl = (provider: OAuthProvider, nonce: string): string => {
    const handoff = new URL('/auth/oauth-response', window.location.origin);
    handoff.searchParams.set('nonce', nonce);
    handoff.searchParams.set('provider', provider);
    return `${socialOauthEndpoint()}/oauth/${provider}/authorize?redirect=${encodeURIComponent(handoff.toString())}`;
};

export const buildAppDeeplink = (app?: string | null): string => `${protocolScheme(app)}://open`;

export const buildOAuthDeeplink = (provider: string, code: string, nonce: string, app?: string | null): string =>
    `${protocolScheme(app)}://oauth?${new URLSearchParams({ provider, code, nonce }).toString()}`;

export const CLI_APP = 'cli';
const CLI_LOOPBACK_HOST = '127.0.0.1';
const CLI_PORT_PATTERN = /^[1-9][0-9]{3,4}$/;
const CLI_PORT_MIN = 1024;
const CLI_PORT_MAX = 65535;

export interface CliLoopbackParams {
    port: string | null;
    host?: string | null;
    provider: string | null;
    code: string;
    nonce: string;
}

const parseCliPort = (port: string | null): number | null => {
    if (!port || !CLI_PORT_PATTERN.test(port)) return null;
    const value = Number(port);
    return value >= CLI_PORT_MIN && value <= CLI_PORT_MAX ? value : null;
};

export const buildCliLoopbackUrl = ({ port, host, provider, code, nonce }: CliLoopbackParams): string | null => {
    const portNumber = parseCliPort(port);
    if (portNumber === null) return null;
    if (host != null && host !== CLI_LOOPBACK_HOST) return null;
    if (!provider || !isOAuthProvider(provider)) return null;
    if (!code || !nonce) return null;
    const url = new URL(`http://${CLI_LOOPBACK_HOST}:${portNumber}/oauth`);
    url.search = new URLSearchParams({ provider, code, nonce }).toString();
    return url.toString();
};

export interface OAuthDeeplinkPayload {
    provider: string;
    code: string;
    nonce?: string;
}

export const parseOAuthDeeplink = (url: string): OAuthDeeplinkPayload | null => {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    if (!OAUTH_DEEPLINK_SCHEMES.includes(parsed.protocol)) return null;
    if (parsed.host.toLowerCase() !== OAUTH_DEEPLINK_HOST || parsed.username || parsed.password) return null;
    if (parsed.pathname !== '' && parsed.pathname !== '/') return null;

    const code = parsed.searchParams.get('code') ?? '';
    const provider = parsed.searchParams.get('provider') ?? '';
    if (!code || !isOAuthProvider(provider)) return null;
    const nonce = parsed.searchParams.get('nonce');
    return nonce ? { provider, code, nonce } : { provider, code };
};
