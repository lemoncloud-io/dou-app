import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';

import { readSession, readSessionDeviceId, sessionCommands } from '@chatic/runtime/api';

import type { CliIo } from '../cli';
import type { Env, Stage } from '../stage/presets';
import { listenForCode } from './loopback';
import type { LoopbackEnded, LoopbackListener } from './loopback';

export const OAUTH_TTL_MS = 10 * 60 * 1000;

const PROVIDER = 'google';
const HANDOFF_PATH = '/auth/oauth-response';
const HANDOFF_APP = 'cli';
const PROD_HANDOFF = 'https://desktop.dou.chatic.io';
const DEV_HANDOFF = 'https://desktop.dou-dev.chatic.io';
const DEFAULT_RELAY = 'https://oauth2.eureka.codes';

export type OpenBrowser = (url: string) => Promise<boolean>;

export interface GoogleLoginDeps {
    open: OpenBrowser;
    signedIn: () => boolean;
    discard: () => Promise<void>;
    prepare: () => Promise<void>;
    exchange: (code: string) => Promise<void>;
    nonce: () => string;
    timeoutMs: number;
}

export interface GoogleLoginContext {
    io: CliIo;
    signal: AbortSignal;
    stage: Stage;
    env: Env;
    json: boolean;
}

const isWeb = (value: URL): boolean => value.protocol === 'https:' || value.protocol === 'http:';

export const handoffOrigin = (stage: Stage, env: Env): string =>
    env.DOU_HANDOFF_URL || (stage === 'prod' ? PROD_HANDOFF : DEV_HANDOFF);

export const relayOrigin = (env: Env): string => env.VITE_SOCIAL_OAUTH_ENDPOINT || DEFAULT_RELAY;

export const authorizeUrl = (relay: string, handoff: string, nonce: string, port: number): string | null => {
    let relayUrl: URL;
    let handoffUrl: URL;
    try {
        relayUrl = new URL(relay);
        handoffUrl = new URL(handoff);
    } catch {
        return null;
    }
    if (!isWeb(relayUrl) || !isWeb(handoffUrl)) return null;
    handoffUrl.pathname = HANDOFF_PATH;
    handoffUrl.search = new URLSearchParams({
        nonce,
        provider: PROVIDER,
        app: HANDOFF_APP,
        port: String(port),
    }).toString();
    handoffUrl.hash = '';
    const url = new URL(`${relayUrl.origin}${relayUrl.pathname.replace(/\/+$/, '')}/oauth/${PROVIDER}/authorize`);
    url.search = new URLSearchParams({ redirect: handoffUrl.toString() }).toString();
    return url.toString();
};

export const browserCommand = (platform: NodeJS.Platform, url: string): [string, string[]] => {
    if (platform === 'darwin') return ['open', [url]];
    if (platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', url]];
    return ['xdg-open', [url]];
};

export const openBrowser: OpenBrowser = url => {
    const [file, args] = browserCommand(process.platform, url);
    return new Promise(resolve => {
        execFile(file, args, error => resolve(!error));
    });
};

export const defaultGoogleDeps = (): GoogleLoginDeps => ({
    open: openBrowser,
    signedIn: () => readSession().auth.isAuthenticated,
    discard: async () => {
        await sessionCommands().logout();
    },
    prepare: async () => {
        await sessionCommands().loginGuestByDevice(readSessionDeviceId());
    },
    exchange: async code => {
        await sessionCommands().loginByOAuthCode(PROVIDER, code, { linkCurrentSession: true });
    },
    nonce: () => randomBytes(16).toString('hex'),
    timeoutMs: OAUTH_TTL_MS,
});

type EndReason = LoopbackEnded | 'rejected' | 'signed-in';

const ENDED_TEXT: Record<EndReason, string> = {
    expired: 'Sign-in expired: the browser did not come back within 10 minutes.',
    aborted: 'sign-in aborted',
    failed: 'Sign-in failed before the browser could return.',
    rejected: 'Sign-in failed: the code from the browser was not accepted.',
    'signed-in': 'This profile is already signed in. Run dou logout first, or use another --profile.',
};

const EXIT: Record<EndReason, number> = { expired: 1, aborted: 130, failed: 1, rejected: 1, 'signed-in': 2 };

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const googleLogin = async (
    { io, signal, stage, env, json }: GoogleLoginContext,
    deps: GoogleLoginDeps = defaultGoogleDeps()
): Promise<number> => {
    const ended = (reason: EndReason, detail?: string): number => {
        if (json) io.out(JSON.stringify({ event: 'ended', reason }));
        if (!json || detail) io.err(detail ? `${ENDED_TEXT[reason]} (${detail})` : ENDED_TEXT[reason]);
        return EXIT[reason];
    };
    const relay = relayOrigin(env);
    const handoff = handoffOrigin(stage, env);
    if (!authorizeUrl(relay, handoff, 'check', 1024)) {
        io.err('The sign-in address is not usable: check VITE_SOCIAL_OAUTH_ENDPOINT and DOU_HANDOFF_URL.');
        return 2;
    }
    if (deps.signedIn()) return ended('signed-in');
    const fail = async (reason: EndReason, detail?: string): Promise<number> => {
        await deps.discard().catch(() => undefined);
        return ended(reason, detail);
    };
    try {
        await deps.prepare();
    } catch (error) {
        return fail('failed', messageOf(error));
    }
    if (signal.aborted) return fail('aborted');
    const nonce = deps.nonce();
    let listener: LoopbackListener;
    try {
        listener = await listenForCode({ nonce, provider: PROVIDER, timeoutMs: deps.timeoutMs, signal });
    } catch (error) {
        return fail('failed', messageOf(error));
    }
    const url = authorizeUrl(relay, handoff, nonce, listener.port) as string;
    if (json) io.out(JSON.stringify({ event: 'open', url }));
    const opened = await deps.open(url);
    if (!json) {
        io.err(opened ? 'Opened Google sign-in in your browser.' : 'Open this address in a browser to sign in:');
        io.err(url);
        io.err('Choose your Google account; if the page asks, press its button to send the sign-in here.');
        io.err('Waiting up to 10 min…');
    }
    const outcome = await listener.result;
    if ('ended' in outcome) return fail(outcome.ended);
    try {
        await deps.exchange(outcome.code);
    } catch (error) {
        return fail('rejected', messageOf(error));
    }
    if (json) io.out(JSON.stringify({ event: 'done' }));
    else io.err('Signed in with Google.');
    return 0;
};
