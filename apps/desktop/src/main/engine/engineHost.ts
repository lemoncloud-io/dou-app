import type { ISecureStorage } from '@chatic/storage-safe-storage';

export type EngineDecline =
    | 'vault-unavailable'
    | 'vault-reset'
    | 'not-moved'
    | 'no-session'
    | 'no-server'
    | 'signed-out'
    | 'unknown';

export type EngineOutcome =
    | { status: 'serving'; userId: string | null; deviceId: string | null }
    | { status: 'declined'; reason: EngineDecline }
    | { status: 'failed'; reason: 'exited' | 'timeout' };

export interface EngineProcess {
    on(event: 'message', listener: (message: unknown) => void): unknown;
    on(event: 'exit', listener: (code: number) => void): unknown;
    postMessage(message: unknown): void;
    kill(): boolean;
}

export type EngineFork = (modulePath: string, args: string[]) => EngineProcess;

export type EngineVault = Pick<ISecureStorage, 'get' | 'save' | 'clear'>;

export interface EngineHostOptions {
    fork: EngineFork;
    vault: EngineVault;
    modulePath: string;
    profile: string;
    stage: 'dev' | 'prod';
    readyTimeoutMs?: number;
    stopGraceMs?: number;
    mcpProgram?: readonly string[];
}

export interface EngineHost {
    start(): Promise<EngineOutcome>;
    stop(): Promise<void>;
    onExit(listener: (code: number) => void): () => void;
}

const DECLINES: ReadonlySet<string> = new Set([
    'vault-unavailable',
    'vault-reset',
    'not-moved',
    'no-session',
    'no-server',
    'signed-out',
]);

const STOP_CAP_MS = 2_000;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

const isStringRecord = (value: unknown): value is Record<string, string> =>
    isRecord(value) && Object.values(value).every(entry => typeof entry === 'string');

const isStringList = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every(entry => typeof entry === 'string');

const answerVault = async (vault: EngineVault, request: Record<string, unknown>): Promise<unknown> => {
    switch (request['op']) {
        case 'read':
            return vault.get().catch(() => ({ status: 'unavailable', reason: 'error', values: {} }));
        case 'save':
            if (!isStringRecord(request['set']) || !isStringList(request['remove'])) return false;
            return vault.save(request['set'], request['remove']).catch(() => false);
        case 'clear':
            return vault.clear().catch(() => false);
        default:
            return false;
    }
};

const textOrNull = (value: unknown): string | null => (typeof value === 'string' ? value : null);

const outcomeOf = (message: Record<string, unknown>): EngineOutcome | null => {
    if (message['status'] === 'serving') {
        return { status: 'serving', userId: textOrNull(message['userId']), deviceId: textOrNull(message['deviceId']) };
    }
    if (message['status'] === 'declined') {
        const reason = message['reason'];
        return {
            status: 'declined',
            reason: typeof reason === 'string' && DECLINES.has(reason) ? (reason as EngineDecline) : 'unknown',
        };
    }
    return null;
};

export const createEngineHost = ({
    fork,
    vault,
    modulePath,
    profile,
    stage,
    readyTimeoutMs = 60_000,
    stopGraceMs = 3_000,
    mcpProgram = [],
}: EngineHostOptions): EngineHost => {
    let child: EngineProcess | null = null;
    let starting: Promise<EngineOutcome> | null = null;
    const exitListeners = new Set<(code: number) => void>();

    return {
        start: () => {
            if (child && starting) return starting;
            starting = new Promise<EngineOutcome>(resolve => {
                let settled = false;
                const settle = (outcome: EngineOutcome): void => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    resolve(outcome);
                };
                let engine: EngineProcess;
                try {
                    engine = fork(modulePath, [stage, profile, ...mcpProgram]);
                } catch {
                    starting = null;
                    resolve({ status: 'failed', reason: 'exited' });
                    return;
                }
                child = engine;
                const timer = setTimeout(() => {
                    settle({ status: 'failed', reason: 'timeout' });
                    engine.kill();
                }, readyTimeoutMs);
                engine.on('message', message => {
                    if (!isRecord(message)) return;
                    if (message['kind'] === 'vault' && typeof message['id'] === 'number') {
                        if (child !== engine) return;
                        const id = message['id'];
                        void answerVault(vault, message)
                            .then(result => {
                                if (child === engine) engine.postMessage({ kind: 'vault', id, result });
                            })
                            .catch(() => undefined);
                        return;
                    }
                    if (message['kind'] !== 'status') return;
                    const outcome = outcomeOf(message);
                    if (outcome) settle(outcome);
                });
                engine.on('exit', code => {
                    const current = child === engine;
                    if (current) child = null;
                    settle({ status: 'failed', reason: 'exited' });
                    if (current) exitListeners.forEach(listener => listener(code));
                });
            });
            return starting;
        },
        stop: () => {
            const running = child;
            if (!running) return Promise.resolve();
            return new Promise<void>(resolve => {
                const kill = setTimeout(() => {
                    if (child === running) running.kill();
                }, stopGraceMs);
                const cap = setTimeout(resolve, stopGraceMs + STOP_CAP_MS);
                running.on('exit', () => {
                    clearTimeout(kill);
                    clearTimeout(cap);
                    resolve();
                });
                running.postMessage({ kind: 'stop' });
            });
        },
        onExit: listener => {
            exitListeners.add(listener);
            return () => exitListeners.delete(listener);
        },
    };
};
