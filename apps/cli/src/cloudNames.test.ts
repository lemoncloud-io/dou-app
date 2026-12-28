import type * as CloudNames from './cloudNames';

type Names = typeof CloudNames;

const session = {
    pairing: { cloudIds: [] as string[], cloudNames: {} as Record<string, string> },
    context: { activeServer: { kind: 'relay' } as { kind: string; cloudId?: string } },
};
const connection = { active: { isVerified: false }, verifiedSlots: [] as string[] };
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
};
const syncPairedCloudName = jest.fn(async (_cloudId: string) => undefined);
const getCloud = jest.fn(async (_payload: unknown, _options: unknown): Promise<{ name?: string }> => ({}));

jest.mock('@chatic/runtime/api', () => ({
    RELAY_SLOT: 'relay',
    readSession: () => session,
    readConnection: () => connection,
    subscribeSession: (listener: () => void) => subscribe(listener),
    subscribeConnection: (listener: () => void) => subscribe(listener),
    syncPairedCloudName: (cloudId: string) => syncPairedCloudName(cloudId),
}));
jest.mock('@chatic/runtime/engine', () => ({
    getRepositories: () => ({
        cloud: {
            getCloud: (payload: unknown, options: unknown) => getCloud(payload, options),
        },
    }),
}));

const load = (): Names => {
    let names: Names | undefined;
    jest.isolateModules(() => {
        names = jest.requireActual<Names>('./cloudNames');
    });
    return names as Names;
};

const enter = (cloudId: string): void => {
    session.context.activeServer = { kind: 'cloud', cloudId };
};
const verify = (...slots: string[]): void => {
    connection.active.isVerified = slots.includes('active');
    connection.verifiedSlots = slots.filter(slot => slot !== 'active');
};
const changed = async (): Promise<void> => {
    [...listeners].forEach(listener => listener());
    await new Promise(resolve => setImmediate(resolve));
};

describe('cloud names', () => {
    beforeEach(() => {
        session.pairing = { cloudIds: [], cloudNames: {} };
        session.context.activeServer = { kind: 'relay' };
        verify();
        listeners.clear();
        jest.resetAllMocks();
        getCloud.mockResolvedValue({ name: ' Lemon ' });
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    it('learns the name of the cloud the session is in once the cloud and the relay are both verified', async () => {
        const { cloudNameOf, startCloudNames } = load();
        enter('i1');
        const stop = startCloudNames();
        verify('active');
        await changed();
        expect(getCloud).not.toHaveBeenCalled();
        expect(cloudNameOf('i1')).toBeNull();

        verify('active', 'relay');
        await changed();
        await changed();
        expect(getCloud.mock.calls).toEqual([[{ id: 'i1' }, { cache: false }]]);
        expect(cloudNameOf('i1')).toBe('Lemon');
        stop();
        expect(listeners.size).toBe(0);
    });

    it('asks again after a reconnect, so a failed ask and a new name both come through', async () => {
        const { cloudNameOf, startCloudNames } = load();
        getCloud.mockRejectedValueOnce(new Error('offline'));
        enter('i1');
        verify('active', 'relay');
        startCloudNames();
        await changed();
        expect(cloudNameOf('i1')).toBeNull();

        verify('relay');
        await changed();
        verify('active', 'relay');
        await changed();
        expect(getCloud).toHaveBeenCalledTimes(2);
        expect(cloudNameOf('i1')).toBe('Lemon');
    });

    it('keeps the name of a paired cloud with the pairing', async () => {
        const { cloudNameOf, startCloudNames } = load();
        session.pairing = { cloudIds: ['p1'], cloudNames: {} };
        syncPairedCloudName.mockImplementation(async cloudId => {
            session.pairing.cloudNames[cloudId] = 'Paired';
        });
        enter('p1');
        verify('active', 'relay');
        startCloudNames();
        await changed();
        expect(syncPairedCloudName.mock.calls).toEqual([['p1']]);
        expect(getCloud).not.toHaveBeenCalled();
        expect(cloudNameOf('p1')).toBe('Paired');
    });

    it('asks nothing outside every cloud', async () => {
        verify('active', 'relay');
        load().startCloudNames();
        await changed();
        expect(getCloud).not.toHaveBeenCalled();
        expect(syncPairedCloudName).not.toHaveBeenCalled();
    });

    it('asks once more a minute after a failed ask on a connection that stays up', async () => {
        jest.useFakeTimers();
        const { CLOUD_NAME_RETRY_MS, cloudNameOf, startCloudNames } = load();
        getCloud.mockRejectedValue(new Error('timeout'));
        enter('i1');
        verify('active', 'relay');
        startCloudNames();
        await jest.advanceTimersByTimeAsync(CLOUD_NAME_RETRY_MS - 1);
        expect(getCloud).toHaveBeenCalledTimes(1);
        await jest.advanceTimersByTimeAsync(1);
        expect(getCloud).toHaveBeenCalledTimes(2);
        await jest.advanceTimersByTimeAsync(CLOUD_NAME_RETRY_MS * 10);
        expect(getCloud).toHaveBeenCalledTimes(2);
        expect(cloudNameOf('i1')).toBeNull();
    });

    it('drops the second ask when the cloud is left or the engine stops', async () => {
        jest.useFakeTimers();
        const { CLOUD_NAME_RETRY_MS, startCloudNames } = load();
        getCloud.mockRejectedValue(new Error('timeout'));
        enter('i1');
        verify('active', 'relay');
        const stop = startCloudNames();
        await jest.advanceTimersByTimeAsync(0);
        session.context.activeServer = { kind: 'relay' };
        [...listeners].forEach(listener => listener());
        await jest.advanceTimersByTimeAsync(CLOUD_NAME_RETRY_MS);
        expect(getCloud).toHaveBeenCalledTimes(1);

        enter('i1');
        [...listeners].forEach(listener => listener());
        await jest.advanceTimersByTimeAsync(0);
        stop();
        await jest.advanceTimersByTimeAsync(CLOUD_NAME_RETRY_MS);
        expect(getCloud).toHaveBeenCalledTimes(2);
    });
});
