import { readSession, runtimeData, sessionCommands, subscribeSession, waitForCloudSocket } from '@chatic/runtime/api';

export const CLOUD_SOCKET_TIMEOUT_MS = 30_000;
export const SITE_COMMIT_TIMEOUT_MS = 10_000;

export interface SiteRow {
    siteId: string;
    name: string | null;
}

export interface SiteList {
    cloudId: string;
    active: string | null;
    selected: string | null;
    sites: SiteRow[];
}

const aborted = (): Error => new Error('aborted');

const untilAbort = <T>(work: Promise<T>, signal?: AbortSignal): Promise<T> => {
    if (!signal) return work;
    if (signal.aborted) return Promise.reject(aborted());
    return new Promise<T>((resolve, reject) => {
        const onAbort = (): void => reject(aborted());
        signal.addEventListener('abort', onAbort, { once: true });
        work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    });
};

const activeCloudId = (): string => {
    const server = readSession().context.activeServer;
    if (server.kind !== 'cloud') throw new Error('no cloud is active: pair into a cloud first');
    return server.cloudId;
};

const connectedCloud = async (signal?: AbortSignal): Promise<string> => {
    const cloudId = activeCloudId();
    if (!(await untilAbort(waitForCloudSocket(cloudId, CLOUD_SOCKET_TIMEOUT_MS), signal))) {
        throw new Error(`cloud ${cloudId} did not connect within ${CLOUD_SOCKET_TIMEOUT_MS / 1000} s`);
    }
    return cloudId;
};

const committedSiteId = (): string | null => readSession().committedSiteId;

const selectedSiteId = (): string | null => readSession().context.activeServer.siteId;

const waitForCommittedSite = (siteId: string, timeoutMs: number): Promise<boolean> =>
    new Promise(resolve => {
        if (committedSiteId() === siteId) return resolve(true);
        const finish = (landed: boolean): void => {
            clearTimeout(timer);
            unsubscribe();
            resolve(landed);
        };
        const timer = setTimeout(() => finish(false), timeoutMs);
        const unsubscribe = subscribeSession(() => {
            if (committedSiteId() === siteId) finish(true);
        });
    });

export const listSites = async (signal?: AbortSignal): Promise<SiteList> => {
    const cloudId = await connectedCloud(signal);
    const { place } = runtimeData().cloudRepositories(cloudId);
    await untilAbort(place.refreshList(), signal);
    const rows = (await place.cacheReadList())?.list ?? [];
    return {
        cloudId,
        active: committedSiteId() ?? selectedSiteId(),
        selected: selectedSiteId(),
        sites: rows
            .filter(row => !!row.id && (row.cid ?? cloudId) === cloudId)
            .map(row => ({ siteId: row.id, name: row.name ?? null })),
    };
};

export const enterSite = async (siteId: string, signal?: AbortSignal): Promise<void> => {
    await connectedCloud(signal);
    await untilAbort(sessionCommands().switchSite(siteId), signal);
    if (!(await untilAbort(waitForCommittedSite(siteId, SITE_COMMIT_TIMEOUT_MS), signal))) {
        throw new Error(`the session stayed on place ${committedSiteId() ?? 'default'}`);
    }
};
