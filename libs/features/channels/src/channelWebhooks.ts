import type { DataRepositories, DomainIssuedWebhook, DomainWebhook, WebhookIssueInput } from '@chatic/runtime';

export type ChannelWebhooksStatus = 'loading' | 'ready' | 'error' | 'unavailable';

export interface ChannelWebhooksState {
    webhooks: DomainWebhook[];
    status: ChannelWebhooksStatus;
}

export type WebhookRepository = Pick<
    DataRepositories['webhook'],
    'list' | 'issue' | 'setPaused' | 'setExpiresAt' | 'remove'
>;

export interface ChannelWebhooksWatch {
    channelId: string | null;
    isVerified: boolean;
}

export interface ChannelWebhooksOptions {
    repository: () => WebhookRepository;
}

export interface ChannelWebhooks {
    subscribe: (listener: () => void) => () => void;
    getState: () => ChannelWebhooksState;
    watch: (input: ChannelWebhooksWatch) => () => void;
    retry: () => void;
    issue: (input: WebhookIssueInput) => Promise<DomainIssuedWebhook>;
    setPaused: (id: string, paused: boolean) => Promise<void>;
    setExpiresAt: (id: string, expiresAt: number) => Promise<void>;
    remove: (id: string) => Promise<void>;
}

const isRuntimeNotAvailable = (error: unknown): boolean =>
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'RUNTIME_NOT_AVAILABLE';

export const createChannelWebhooks = ({ repository }: ChannelWebhooksOptions): ChannelWebhooks => {
    let state: ChannelWebhooksState = { webhooks: [], status: 'loading' };
    const listeners = new Set<() => void>();
    let watched: ChannelWebhooksWatch | null = null;
    let cancelLoad: (() => void) | null = null;
    let refusedBy: WebhookRepository | null = null;

    const set = (change: Partial<ChannelWebhooksState>) => {
        state = { ...state, ...change };
        listeners.forEach(listener => listener());
    };

    const setWebhooks = (update: (rows: DomainWebhook[]) => DomainWebhook[]) =>
        set({ webhooks: update(state.webhooks) });

    const patch = (id: string, change: Partial<DomainWebhook>) =>
        setWebhooks(rows => rows.map(row => (row.id === id ? { ...row, ...change } : row)));

    const run = ({ channelId, isVerified }: ChannelWebhooksWatch) => {
        cancelLoad?.();
        cancelLoad = null;
        const source = repository();
        if (refusedBy === source) return;
        refusedBy = null;
        setWebhooks(() => []);
        if (!channelId) return;
        set({ status: 'loading' });
        if (!isVerified) return;
        let cancelled = false;
        cancelLoad = () => {
            cancelled = true;
        };
        source
            .list(channelId)
            .then(rows => {
                if (cancelled) return;
                set({ webhooks: rows, status: 'ready' });
            })
            .catch(error => {
                if (cancelled) return;
                if (!isRuntimeNotAvailable(error)) return set({ status: 'error' });
                refusedBy = source;
                set({ status: 'unavailable' });
            });
    };

    return {
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        getState: () => state,
        watch: input => {
            watched = input;
            run(input);
            return () => {
                if (watched !== input) return;
                cancelLoad?.();
                cancelLoad = null;
            };
        },
        retry: () => {
            if (watched) run(watched);
        },
        issue: async input => {
            const channelId = watched?.channelId;
            if (!channelId) throw new Error('no channel');
            const issued = await repository().issue(channelId, input);
            setWebhooks(rows => [issued.webhook, ...rows]);
            return issued;
        },
        setPaused: async (id, paused) => {
            await repository().setPaused(id, paused);
            patch(id, { paused });
        },
        setExpiresAt: async (id, expiresAt) => {
            await repository().setExpiresAt(id, expiresAt);
            patch(id, { expiresAt });
        },
        remove: async id => {
            await repository().remove(id);
            setWebhooks(rows => rows.filter(row => row.id !== id));
        },
    };
};
