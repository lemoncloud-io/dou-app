import type { RuntimeEngine } from '@chatic/runtime/engine';

import { createRuntimeHold } from './runtimeHold';
import type { RuntimeHold } from './runtimeHold';

export interface NodeRuntimeHostOptions {
    hold?: RuntimeHold;
    holdsSession?: (engine: RuntimeEngine) => boolean;
    onError?: (where: 'hold' | 'ended', error: unknown) => void;
}

export interface NodeRuntimeHost {
    attach(engine: RuntimeEngine): () => void;
    start(): Promise<RuntimeEngine>;
    engine(): RuntimeEngine | null;
    holdsSession(): boolean;
    onHoldChange(listener: (held: boolean) => void): () => void;
    endSession(params: URLSearchParams): void;
    onSessionEnded(listener: (params: URLSearchParams) => void): () => void;
}

const isGuest = (user: Record<string, unknown> | null): boolean => user?.['userRole'] === 'guest';

export const engineIsSignedIn = (engine: RuntimeEngine): boolean => {
    const { auth, relayUser, activeUser, pairing } = engine.session.snapshot();
    if (!auth.isAuthenticated) return false;
    return pairing?.isPairedSession === true || (!isGuest(relayUser) && !isGuest(activeUser));
};

export const createNodeRuntimeHost = ({
    hold = createRuntimeHold(),
    holdsSession = engineIsSignedIn,
    onError,
}: NodeRuntimeHostOptions = {}): NodeRuntimeHost => {
    let attached: RuntimeEngine | null = null;
    let waiting: { promise: Promise<RuntimeEngine>; resolve: (engine: RuntimeEngine) => void } | null = null;
    const ended = new Set<(params: URLSearchParams) => void>();

    const release = () => {
        if (!attached || !hold.read() || !waiting) return;
        const { resolve } = waiting;
        waiting = null;
        resolve(attached);
    };

    const refresh = () => {
        let next = false;
        if (attached) {
            try {
                next = holdsSession(attached);
            } catch (error) {
                onError?.('hold', error);
            }
        }
        hold.set(next);
        release();
    };

    return {
        attach: engine => {
            attached = engine;
            const stop = engine.session.subscribe(refresh);
            refresh();
            return () => {
                stop();
                if (attached !== engine) return;
                attached = null;
                refresh();
            };
        },
        start: () => {
            if (attached && hold.read()) return Promise.resolve(attached);
            if (!waiting) {
                let resolve: (engine: RuntimeEngine) => void = () => undefined;
                const promise = new Promise<RuntimeEngine>(done => {
                    resolve = done;
                });
                waiting = { promise, resolve };
            }
            return waiting.promise;
        },
        engine: () => attached,
        holdsSession: () => hold.read(),
        onHoldChange: listener => hold.subscribe(() => listener(hold.read())),
        endSession: params => {
            refresh();
            ended.forEach(listener => {
                try {
                    listener(params);
                } catch (error) {
                    onError?.('ended', error);
                }
            });
        },
        onSessionEnded: listener => {
            ended.add(listener);
            return () => {
                ended.delete(listener);
            };
        },
    };
};
