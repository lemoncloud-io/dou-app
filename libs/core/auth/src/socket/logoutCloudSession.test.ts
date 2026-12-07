import { logoutCloudSession } from './logoutCloudSession';
import { cloudSession } from '../session/cloudSession';
import { getCommittedCloudId } from '@chatic/session/store';
import { backgroundClouds, resetBackgroundClouds } from '@chatic/transport/socket/backgroundClouds';
import { getSocketManager } from '@chatic/transport/socket/runtime';
import { RELAY_SLOT } from '@chatic/transport/socket/utils/slotKey';

jest.mock('@chatic/logger', () => ({
    ...jest.requireActual('@chatic/logger'),
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

jest.mock('../session/cloudSession', () => ({
    cloudSession: { clearStores: jest.fn() },
}));

jest.mock('@chatic/session/store', () => ({
    getCommittedCloudId: jest.fn(),
}));

const mockRecentClouds = jest.fn((): string[] => []);
const mockDropCached = jest.fn();
const mockPeekCached = jest.fn((_cid: string): unknown => ({
    delegationToken: { wss: 'wss://cloud' },
    cloudToken: { Token: { identityToken: 'token' } },
}));
jest.mock('@chatic/session/store/stores', () => ({
    cloudStore: {
        getRecentClouds: () => mockRecentClouds(),
        peekCachedCloudTokens: (cid: string) => mockPeekCached(cid),
        dropCachedCloudTokens: (cid: string) => mockDropCached(cid),
    },
}));

jest.mock('@chatic/transport/socket/runtime', () => ({
    getSocketManager: jest.fn(),
}));

const mockedLogoutCloud = cloudSession.clearStores as jest.Mock;
const mockedGetManager = getSocketManager as jest.MockedFunction<typeof getSocketManager>;
const mockedGetCommittedCloudId = getCommittedCloudId as jest.MockedFunction<typeof getCommittedCloudId>;

const managerWith = (bySlot: { relay?: unknown; cloud?: unknown }) =>
    ({
        getClient: jest.fn((slot: string) => {
            const auth = slot === RELAY_SLOT ? bySlot.relay : bySlot.cloud;
            return auth ? { auth } : null;
        }),
    }) as never;

describe('logoutCloudSession', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        resetBackgroundClouds();
        mockRecentClouds.mockReturnValue([]);
        mockedGetCommittedCloudId.mockReturnValue('cloud-1');
    });

    it('notifies ONLY the cloud socket, then clears the cloud store (relay untouched, §8-5)', async () => {
        const cloudLogout = jest.fn().mockResolvedValue(undefined);
        const relayLogout = jest.fn().mockResolvedValue(undefined);
        mockedGetManager.mockReturnValue(
            managerWith({ relay: { logout: relayLogout }, cloud: { logout: cloudLogout } })
        );

        await logoutCloudSession();

        expect(cloudLogout).toHaveBeenCalledTimes(1);
        expect(relayLogout).not.toHaveBeenCalled();
        expect(mockedLogoutCloud).toHaveBeenCalledTimes(1);
    });

    it('drops the cached tokens of the cloud it signs the socket out of — the server ended them', async () => {
        mockedGetManager.mockReturnValue(managerWith({ cloud: { logout: jest.fn().mockResolvedValue(undefined) } }));

        await logoutCloudSession();

        expect(mockDropCached).toHaveBeenCalledWith('cloud-1');
    });

    it('keeps the cached tokens of a cloud it does not sign out of', async () => {
        backgroundClouds.setJoined(['cloud-1', 'cloud-2']);
        mockedGetManager.mockReturnValue(managerWith({ cloud: { logout: jest.fn().mockResolvedValue(undefined) } }));

        await logoutCloudSession();

        expect(mockDropCached).not.toHaveBeenCalled();
    });

    it('clears the cloud store even when the cloud socket is absent', async () => {
        mockedGetManager.mockReturnValue(managerWith({}));

        await expect(logoutCloudSession()).resolves.toBeUndefined();
        expect(mockedLogoutCloud).toHaveBeenCalledTimes(1);
    });

    it('skips the socket notify entirely when no cloud is committed, but still clears the store', async () => {
        mockedGetCommittedCloudId.mockReturnValue(null);
        const cloudLogout = jest.fn().mockResolvedValue(undefined);
        mockedGetManager.mockReturnValue(managerWith({ cloud: { logout: cloudLogout } }));

        await expect(logoutCloudSession()).resolves.toBeUndefined();

        expect(cloudLogout).not.toHaveBeenCalled();
        expect(mockedLogoutCloud).toHaveBeenCalledTimes(1);
    });

    it('does NOT log out of a cloud that stays a background session — leaving is not signing out', async () => {
        backgroundClouds.setJoined(['cloud-1', 'cloud-2']);
        const cloudLogout = jest.fn().mockResolvedValue(undefined);
        mockedGetManager.mockReturnValue(managerWith({ cloud: { logout: cloudLogout } }));

        await logoutCloudSession();

        expect(cloudLogout).not.toHaveBeenCalled();
        expect(mockedLogoutCloud).toHaveBeenCalledTimes(1);
    });

    it('logs out of a kept cloud whose cached entry its slot could not sign from — it will be torn down', async () => {
        backgroundClouds.setJoined(['cloud-1']);
        mockPeekCached.mockReturnValueOnce(null);
        const cloudLogout = jest.fn().mockResolvedValue(undefined);
        mockedGetManager.mockReturnValue(managerWith({ cloud: { logout: cloudLogout } }));

        await logoutCloudSession();

        expect(cloudLogout).toHaveBeenCalledTimes(1);
    });

    it('leaves a joined cloud past the cap to the binder — it signs off every cap-dropped slot', async () => {
        backgroundClouds.setJoined(['cloud-1', 'cloud-2', 'cloud-3', 'cloud-4', 'cloud-5', 'cloud-6']);
        mockRecentClouds.mockReturnValue(['cloud-2', 'cloud-3', 'cloud-4', 'cloud-5', 'cloud-6', 'cloud-1']);
        const cloudLogout = jest.fn().mockResolvedValue(undefined);
        mockedGetManager.mockReturnValue(managerWith({ cloud: { logout: cloudLogout } }));

        await logoutCloudSession();

        expect(cloudLogout).not.toHaveBeenCalled();
    });

    it('does not log out of a cloud a send is still in flight to, even one no longer joined', async () => {
        const release = backgroundClouds.hold('cloud-1');
        const cloudLogout = jest.fn().mockResolvedValue(undefined);
        mockedGetManager.mockReturnValue(managerWith({ cloud: { logout: cloudLogout } }));

        await logoutCloudSession();

        expect(cloudLogout).not.toHaveBeenCalled();
        expect(mockedLogoutCloud).toHaveBeenCalledTimes(1);
        release();
    });
});
