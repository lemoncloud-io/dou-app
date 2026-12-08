import type { EngineHost } from './engineHost';
import type { LinkOutcome, PushedType, RuntimeLink } from './runtimeLink';

export type SessionDecision = 'undecided' | 'starting' | 'native' | 'web';

export interface RuntimeOfferValue {
    sessionOwner: 'native';
    contracts: number[];
    held: boolean;
}

export interface EngineConnectOptions {
    onPush: (type: PushedType, data: unknown) => void;
    onClose: () => void;
}

export interface EngineSessionDeps {
    host: Pick<EngineHost, 'start' | 'stop' | 'onExit'>;
    backup: () => Promise<boolean>;
    connect: (options: EngineConnectOptions) => Promise<RuntimeLink | null>;
    reloadPage: () => void;
    contracts: readonly number[];
    restartDelaysMs?: readonly number[];
    restartBudget?: { count: number; windowMs: number };
    helloWaitMs?: number;
    wait?: (ms: number, signal?: AbortSignal) => Promise<void>;
    now?: () => number;
    log?: (event: string, data?: Record<string, unknown>) => void;
}

export interface EngineSession {
    offer(): RuntimeOfferValue;
    answer(type: string, data: unknown): Promise<LinkOutcome>;
    pageLoading(): void;
    beforePageVaultRead(): Promise<void>;
    refusesPageVaultWrites(): boolean;
    onPush(listener: (type: PushedType, data: unknown) => void): () => void;
    decision(): SessionDecision;
    handBack(): Promise<void>;
    stop(): Promise<void>;
}

const PAGE_OWNS: LinkOutcome = { ok: false, code: 'NOT_FOUND', message: 'The shell left the session to the page.' };
const RESTARTING: LinkOutcome = { ok: false, code: 'RUNTIME_STARTING', message: 'The dou engine is starting.' };

const defaultWait = (ms: number, signal?: AbortSignal): Promise<void> =>
    new Promise(resolve => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            resolve();
        });
    });

export const createEngineSession = ({
    host,
    backup,
    connect,
    reloadPage,
    contracts,
    restartDelaysMs = [1_000, 2_000, 4_000],
    restartBudget = { count: 3, windowMs: 60_000 },
    helloWaitMs = 5_000,
    wait = defaultWait,
    now = Date.now,
    log = () => undefined,
}: EngineSessionDeps): EngineSession => {
    let decision: SessionDecision = 'undecided';
    let deciding: Promise<void> | null = null;
    let releasing: Promise<void> | null = null;
    let recovering = false;
    let link: RuntimeLink | null = null;
    let helloThisLoad = false;
    let stopping = false;
    const restarts: number[] = [];
    const listeners = new Set<(type: PushedType, data: unknown) => void>();

    const dropLink = (): void => {
        const current = link;
        link = null;
        current?.close();
    };

    const bring = async (): Promise<boolean> => {
        const outcome = await host.start();
        if (outcome.status !== 'serving') {
            log('engine.not_serving', { outcome });
            await host.stop();
            return false;
        }
        const linked = await connect({
            onPush: (type, data) => listeners.forEach(listener => listener(type, data)),
            onClose: () => {
                if (link !== linked) return;
                link = null;
                void recover('link-closed');
            },
        });
        if (linked) {
            link = linked;
            return true;
        }
        log('engine.unreachable');
        await host.stop();
        return false;
    };

    const takeOver = async (): Promise<void> => {
        try {
            if (!(await backup())) {
                log('engine.backup_failed');
                decision = 'web';
                return;
            }
            if (stopping) {
                decision = 'web';
                return;
            }
            decision = (await bring()) ? 'native' : 'web';
        } catch (error) {
            log('engine.takeover_failed', { error: String(error) });
            await host.stop().catch(() => undefined);
            decision = 'web';
        }
        log('engine.session_decided', { decision });
    };

    const decide = (): Promise<void> => {
        if (decision === 'undecided') {
            if (stopping) {
                decision = 'web';
                return Promise.resolve();
            }
            decision = 'starting';
            deciding = takeOver();
        }
        return deciding ?? Promise.resolve();
    };

    const giveUp = (): void => {
        log('engine.gave_up');
        decision = 'web';
        reloadPage();
    };

    const recover = async (why: string): Promise<void> => {
        if (stopping || recovering || decision !== 'native') return;
        recovering = true;
        log('engine.lost', { why });
        try {
            dropLink();
            await host.stop();
            const since = now() - restartBudget.windowMs;
            while (restarts.length > 0 && (restarts[0] ?? 0) < since) restarts.shift();
            if (restarts.length >= restartBudget.count) {
                giveUp();
                return;
            }
            restarts.push(now());
            for (const delay of restartDelaysMs) {
                await wait(delay);
                if (stopping || decision !== 'native') return;
                if (await bring()) {
                    if (stopping) return;
                    log('engine.restarted');
                    reloadPage();
                    return;
                }
            }
            giveUp();
        } finally {
            recovering = false;
        }
    };

    host.onExit(code => {
        if (!link) return;
        link = null;
        void recover(`exit ${code}`);
    });

    const release = (): Promise<void> => {
        releasing ??= (async () => {
            stopping = true;
            dropLink();
            await host.stop();
            decision = 'web';
            log('engine.released_to_page');
        })();
        return releasing;
    };

    return {
        offer: () => ({
            sessionOwner: 'native',
            contracts: [...contracts],
            held: decision === 'native' || decision === 'starting',
        }),
        answer: async (type, data) => {
            if (type === 'RuntimeHello') {
                helloThisLoad = true;
                const decided = decide().then(() => true);
                const stopWaiting = new AbortController();
                const waited = await Promise.race([
                    decided,
                    wait(helloWaitMs, stopWaiting.signal).then(() => false),
                ]).finally(() => stopWaiting.abort());
                if (!waited) return RESTARTING;
            } else if (decision === 'starting') {
                await deciding;
            }
            if (releasing) await releasing;
            if (decision !== 'native') return PAGE_OWNS;
            return link ? link.forward(type, data) : RESTARTING;
        },
        pageLoading: () => {
            helloThisLoad = false;
        },
        beforePageVaultRead: async () => {
            if (decision === 'starting') await deciding;
            if (decision === 'native' && !helloThisLoad) await release();
            else if (releasing) await releasing;
        },
        refusesPageVaultWrites: () => decision === 'native' || decision === 'starting',
        onPush: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        decision: () => decision,
        handBack: async () => {
            if (decision === 'starting') await deciding;
            if (decision === 'native') await release();
        },
        stop: async () => {
            stopping = true;
            dropLink();
            await host.stop();
        },
    };
};
