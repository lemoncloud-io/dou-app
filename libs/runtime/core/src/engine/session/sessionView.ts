import {
    isInOwnCloudSession,
    isPairedSession,
    pairedClouds,
    registerSessionLogoutCallback,
    signInMethod,
} from '@chatic/auth';
import {
    cloudStore,
    getActiveSessionUser,
    getCommittedSessionSiteId,
    getGlobalSessionContext,
    getRelaySessionUser,
    getSessionAuthSnapshot,
    getUidsInClouds,
    sessionSignal,
    subscribeSessionSignal,
} from '@chatic/session';
import type { GlobalSessionContext, IdentityContext } from '@chatic/session';
import { logger } from '@chatic/logger';
import { backgroundClouds } from '@chatic/transport';

import type {
    ActiveServerView,
    IdentityView,
    SessionAuthView,
    SessionContextView,
    SessionSnapshot,
    SessionView,
} from './snapshot';

const memoBySource = <Source, Value>(project: (source: Source) => Value) => {
    let last: { source: Source; value: Value } | null = null;
    return (source: Source): Value => {
        if (!last || last.source !== source) last = { source, value: project(source) };
        return last.value;
    };
};

const memoByContent = <Value>() => {
    let last: { text: string; value: Value } | null = null;
    return (next: Value): Value => {
        const text = JSON.stringify(next) ?? 'undefined';
        if (!last || last.text !== text) last = { text, value: next };
        return last.value;
    };
};

const messageOf = (error: unknown): string | null => {
    if (error === null || error === undefined) return null;
    return error instanceof Error ? error.message : String(error);
};

const toIdentityView = (identity: IdentityContext): IdentityView => ({
    isInitialized: identity.isInitialized,
    isAuthenticated: identity.isAuthenticated,
    error: messageOf(identity.error),
    userId: identity.userId,
    delegatorId: identity.delegatorId,
});

const toActiveServerView = (server: GlobalSessionContext['activeServer']): ActiveServerView =>
    server.kind === 'cloud'
        ? { kind: 'cloud', cloudId: server.cloudId, siteId: server.siteId, backend: server.backend, wss: server.wss }
        : { kind: 'relay', backend: server.backend, wss: server.wss, siteId: server.siteId };

export const createCoreSessionView = (): SessionView => {
    let stale = true;
    let wired = false;
    let current: SessionSnapshot | null = null;

    const logoutListeners = new Set<() => void>();
    let logoutRegistered = false;
    const registerLogout = (): void => {
        if (logoutRegistered || logoutListeners.size === 0) return;
        logoutRegistered = true;
        registerSessionLogoutCallback(() => {
            logoutRegistered = false;
            for (const listener of [...logoutListeners]) {
                try {
                    listener();
                } catch (error) {
                    logger.error('AUTH', 'A sign-out listener threw', { error });
                }
            }
            void Promise.resolve().then(registerLogout);
        });
    };

    const markStale = (): void => {
        stale = true;
    };

    const ensureWired = (): void => {
        if (wired) return;
        wired = true;
        sessionSignal.registerInvalidator(markStale);
        backgroundClouds.subscribe(markStale);
        pairedClouds.subscribe(markStale);
        pairedClouds.subscribeNames(markStale);
        signInMethod.subscribe(markStale);
        cloudStore.subscribeUidSources(markStale);
    };

    const identityView = memoBySource(toIdentityView);
    const contextView = memoBySource(
        (context: GlobalSessionContext): SessionContextView => ({
            relay: {
                backend: context.relay.backend,
                wss: context.relay.wss,
                siteId: context.relay.siteId,
                isAuthenticated: context.relay.isAuthenticated,
            },
            cloud: {
                cloudId: context.cloud.cloudId,
                siteId: context.cloud.siteId,
                backend: context.cloud.backend,
                wss: context.cloud.wss,
                isActive: context.cloud.isActive,
            },
            identity: identityView(context.identity),
            activeServer: toActiveServerView(context.activeServer),
        })
    );
    const authView = memoBySource(
        (auth: ReturnType<typeof getSessionAuthSnapshot>): SessionAuthView => ({
            isInitialized: auth.isInitialized,
            isAuthenticated: auth.isAuthenticated,
            error: messageOf(auth.error),
        })
    );
    const activeUser = memoByContent<SessionSnapshot['activeUser']>();
    const relayUser = memoByContent<SessionSnapshot['relayUser']>();
    const uidByCloud = memoByContent<SessionSnapshot['uidByCloud']>();
    const pairing = memoByContent<SessionSnapshot['pairing']>();

    const read = (): SessionSnapshot => ({
        context: contextView(getGlobalSessionContext()),
        auth: authView(getSessionAuthSnapshot()),
        activeUser: activeUser(getActiveSessionUser()),
        relayUser: relayUser(getRelaySessionUser()),
        committedSiteId: getCommittedSessionSiteId(),
        uidByCloud: uidByCloud(getUidsInClouds()),
        pairing: pairing({
            isPairedSession: isPairedSession(),
            isInOwnCloudSession: isInOwnCloudSession(),
            cloudIds: pairedClouds.list(),
            cloudNames: pairedClouds.names(),
        }),
        signInMethod: signInMethod.read(),
    });

    const samePartsAs = (previous: SessionSnapshot, next: SessionSnapshot): boolean =>
        (Object.keys(next) as (keyof SessionSnapshot)[]).every(key => previous[key] === next[key]);

    return {
        snapshot() {
            ensureWired();
            if (current && !stale) return current;
            const next = read();
            stale = false;
            if (!current || !samePartsAs(current, next)) current = next;
            return current;
        },

        subscribe(listener) {
            ensureWired();
            const offSession = subscribeSessionSignal(listener);
            const offBackground = backgroundClouds.subscribe(listener);
            const offPaired = pairedClouds.subscribe(listener);
            const offNames = pairedClouds.subscribeNames(listener);
            const offUids = cloudStore.subscribeUidSources(listener);
            const offMethod = signInMethod.subscribe(listener);
            return () => {
                offMethod();
                offSession();
                offBackground();
                offPaired();
                offNames();
                offUids();
            };
        },

        onLogout(listener) {
            logoutListeners.add(listener);
            registerLogout();
            return () => {
                logoutListeners.delete(listener);
            };
        },
    };
};
