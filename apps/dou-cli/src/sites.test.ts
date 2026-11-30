import { CLOUD_SOCKET_TIMEOUT_MS, enterSite, listSites } from './sites';

const session = {
    committedSiteId: null as string | null,
    context: { activeServer: { kind: 'cloud', cloudId: 'c1', siteId: null as string | null } },
};
const listeners = new Set<() => void>();
const commit = (siteId: string | null): void => {
    session.committedSiteId = siteId;
    listeners.forEach(listener => listener());
};
const waitForCloudSocket = jest.fn(async (_cid: string, _timeout: number) => true);
const switchSite = jest.fn(async (siteId: string) => {
    session.context.activeServer.siteId = siteId;
    setTimeout(() => commit(siteId), 0);
});
const cloudRepositories = jest.fn();
const place = {
    refreshList: jest.fn(async () => undefined),
    cacheReadList: jest.fn(async () => ({
        list: [
            { id: 's1', name: 'Home', cid: 'c1' },
            { id: 's2', name: null, cid: 'c1' },
            { id: 's9', name: 'Elsewhere', cid: 'c9' },
        ],
    })),
};

jest.mock('@chatic/runtime/api', () => ({
    readSession: () => session,
    subscribeSession: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    },
    waitForCloudSocket: (cid: string, timeout: number) => waitForCloudSocket(cid, timeout),
    sessionCommands: () => ({ switchSite: (siteId: string) => switchSite(siteId) }),
    runtimeData: () => ({ cloudRepositories: (cid: string) => (cloudRepositories(cid), { place }) }),
}));

describe('sites', () => {
    beforeEach(() => {
        session.committedSiteId = null;
        session.context.activeServer = { kind: 'cloud', cloudId: 'c1', siteId: null };
        listeners.clear();
        jest.clearAllMocks();
    });

    it('lists the active cloud places on that cloud graph after refreshing them over the connected socket', async () => {
        session.committedSiteId = 's1';
        await expect(listSites()).resolves.toEqual({
            cloudId: 'c1',
            active: 's1',
            selected: null,
            sites: [
                { siteId: 's1', name: 'Home' },
                { siteId: 's2', name: null },
            ],
        });
        expect(waitForCloudSocket).toHaveBeenCalledWith('c1', CLOUD_SOCKET_TIMEOUT_MS);
        expect(cloudRepositories).toHaveBeenCalledWith('c1');
        expect(place.refreshList).toHaveBeenCalledTimes(1);
    });

    it('refuses when no cloud is active or the cloud never connects', async () => {
        session.context.activeServer = { kind: 'relay', siteId: null } as never;
        await expect(listSites()).rejects.toThrow('no cloud is active');
        session.context.activeServer = { kind: 'cloud', cloudId: 'c1', siteId: null };
        waitForCloudSocket.mockResolvedValueOnce(false);
        await expect(enterSite('s2')).rejects.toThrow('cloud c1 did not connect');
        expect(switchSite).not.toHaveBeenCalled();
    });

    it('resolves once the session token names the new place', async () => {
        await expect(enterSite('s2')).resolves.toBeUndefined();
        expect(switchSite).toHaveBeenCalledWith('s2');
        expect(session.committedSiteId).toBe('s2');
        expect(listeners.size).toBe(0);
    });

    it('fails when the switch resolves but the token stays on the old place', async () => {
        jest.useFakeTimers();
        try {
            session.committedSiteId = 's1';
            switchSite.mockImplementationOnce(async (siteId: string) => {
                session.context.activeServer.siteId = siteId;
            });
            const entering = enterSite('s2');
            const outcome = expect(entering).rejects.toThrow('the session stayed on place s1');
            await jest.advanceTimersByTimeAsync(10_000);
            await outcome;
        } finally {
            jest.useRealTimers();
        }
    });

    it('passes a server refusal through and stops waiting on abort', async () => {
        switchSite.mockRejectedValueOnce(new Error('403 NOT ALLOWED'));
        await expect(enterSite('s1')).rejects.toThrow('403 NOT ALLOWED');

        const controller = new AbortController();
        waitForCloudSocket.mockImplementationOnce(() => new Promise(() => undefined));
        const listing = listSites(controller.signal);
        controller.abort();
        await expect(listing).rejects.toThrow('aborted');
    });
});
