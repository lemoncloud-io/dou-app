import { NotYourCloudError, enterCloud, listClouds } from './clouds';

const session = {
    pairing: { cloudIds: [] as string[], cloudNames: {} as Record<string, string> },
    context: { activeServer: { kind: 'relay' } as { kind: string; cloudId?: string } },
};
const fetchCloudCatalog = jest.fn(async (_params: unknown): Promise<{ list: unknown[] }> => ({ list: [] }));
const cloudNameOf = jest.fn((_cloudId: string): string | null => null);

const switchCloud = jest.fn(async (_cloudId: string) => undefined);
const logoutCloud = jest.fn(async () => undefined);
const waitForCloudSocket = jest.fn(async (_cloudId: string, _timeout: number) => true);

jest.mock('@chatic/runtime/api', () => ({
    RELAY_CLOUD_ID: 'default',
    readSession: () => session,
    sessionCommands: () => ({ switchCloud: (id: string) => switchCloud(id), logoutCloud: () => logoutCloud() }),
    waitForCloudSocket: (id: string, timeout: number) => waitForCloudSocket(id, timeout),
}));
jest.mock('@chatic/runtime/engine', () => ({
    getRepositories: () => ({ cloud: { fetchCloudCatalog: (params: unknown) => fetchCloudCatalog(params) } }),
}));
jest.mock('./cloudNames', () => ({ cloudNameOf: (cloudId: string) => cloudNameOf(cloudId) }));

describe('listClouds', () => {
    beforeEach(() => {
        session.pairing = { cloudIds: [], cloudNames: {} };
        session.context.activeServer = { kind: 'relay' };
        fetchCloudCatalog.mockReset();
        fetchCloudCatalog.mockResolvedValue({ list: [] });
        jest.clearAllMocks();
    });

    it("lists an account's own clouds, which no pairing put on the paired list", async () => {
        fetchCloudCatalog.mockResolvedValue({
            list: [
                { id: '1000004', name: 'Team Cloud' },
                { id: '1000002', name: 'Lab Cloud' },
            ],
        });
        session.context.activeServer = { kind: 'cloud', cloudId: '1000004' };

        await expect(listClouds()).resolves.toEqual({
            active: '1000004',
            clouds: [
                { cloudId: '1000004', name: 'Team Cloud', kind: 'cloud' },
                { cloudId: '1000002', name: 'Lab Cloud', kind: 'cloud' },
            ],
        });
        expect(fetchCloudCatalog).toHaveBeenCalledWith({ limit: -1 });
    });

    it('keeps the paired clouds first and names them from the catalogue when it has them', async () => {
        session.pairing = { cloudIds: ['p1', 'p2'], cloudNames: { p1: 'Paired' } };
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'p2', name: 'From catalogue' }, { id: 'c3' }] });

        await expect(listClouds()).resolves.toEqual({
            active: null,
            clouds: [
                { cloudId: 'p1', name: 'Paired', kind: 'cloud' },
                { cloudId: 'p2', name: 'From catalogue', kind: 'cloud' },
                { cloudId: 'c3', name: null, kind: 'cloud' },
            ],
        });
    });

    it('still lists the paired clouds when the catalogue cannot be read', async () => {
        session.pairing = { cloudIds: ['p1'], cloudNames: {} };
        fetchCloudCatalog.mockRejectedValue(new Error('offline'));

        await expect(listClouds()).resolves.toEqual({
            active: null,
            clouds: [{ cloudId: 'p1', name: null, kind: 'cloud' }],
        });
    });

    it('lists the cloud the session is in even when it is neither paired nor in the catalogue, with its name', async () => {
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c3', name: 'Mine' }] });
        cloudNameOf.mockReturnValueOnce('Invited');
        session.context.activeServer = { kind: 'cloud', cloudId: 'i1' };

        await expect(listClouds()).resolves.toEqual({
            active: 'i1',
            clouds: [
                { cloudId: 'c3', name: 'Mine', kind: 'cloud' },
                { cloudId: 'i1', name: 'Invited', kind: 'cloud' },
            ],
        });
        expect(cloudNameOf).toHaveBeenCalledWith('i1');
    });

    it('puts the relay first, and names it active outside every cloud, when asked for it', async () => {
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1', name: 'One' }] });

        await expect(listClouds({ withRelay: true })).resolves.toEqual({
            active: 'default',
            clouds: [
                { cloudId: 'default', name: null, kind: 'relay' },
                { cloudId: 'c1', name: 'One', kind: 'cloud' },
            ],
        });
    });
});

describe('enterCloud', () => {
    beforeEach(() => {
        session.pairing = { cloudIds: [], cloudNames: {} };
        session.context.activeServer = { kind: 'cloud', cloudId: 'c1' };
        fetchCloudCatalog.mockResolvedValue({ list: [{ id: 'c1' }, { id: 'c2' }] });
        jest.clearAllMocks();
        waitForCloudSocket.mockResolvedValue(true);
    });

    it('switches to one of the clouds and waits for its socket', async () => {
        await enterCloud('c2');

        expect(switchCloud).toHaveBeenCalledWith('c2');
        expect(waitForCloudSocket).toHaveBeenCalledWith('c2', expect.any(Number));
    });

    it('leaves the cloud for the relay the way the web home does', async () => {
        await enterCloud('default');

        expect(logoutCloud).toHaveBeenCalledTimes(1);
        expect(switchCloud).not.toHaveBeenCalled();
    });

    it('refuses a cloud that is not one of them', async () => {
        await expect(enterCloud('c9')).rejects.toBeInstanceOf(NotYourCloudError);
        expect(switchCloud).not.toHaveBeenCalled();
    });

    it('fails when the cloud socket does not connect', async () => {
        waitForCloudSocket.mockResolvedValue(false);

        await expect(enterCloud('c2')).rejects.toThrow('cloud c2 did not connect');
    });
});
