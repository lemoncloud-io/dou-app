const mockRun = jest.fn();
const mockAcquire = jest.fn();
const mockGrantListeners = new Set<(permission: string) => void>();
let mockHost: { run: (engine: unknown) => unknown } | undefined;

jest.mock('@chatic/runtime-mobile/polyfills', () => ({}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('react-native-config', () => ({ __esModule: true, default: {} }));
jest.mock('react-native-device-info', () => ({
    __esModule: true,
    default: { getUniqueIdSync: () => 'device-1' },
}));
jest.mock('@chatic/push-mobile', () => ({ acquirePushToken: (...args: unknown[]) => mockAcquire(...args) }));
jest.mock('@chatic/runtime-mobile', () => ({ runNativeRuntime: (...args: unknown[]) => mockRun(...args) }));
jest.mock('../../../config/mobile', () => ({ startMobileRuntime: jest.fn() }));
jest.mock('../../bridge/ShareIntakeBridge', () => ({ ShareIntakeBridge: { canSaveDestinations: false } }));
jest.mock('../../utils/device', () => ({ getUserAgent: jest.fn() }));
jest.mock('../appRestart', () => ({ appRestart: {} }));
jest.mock('../provider', () => ({
    provider: {
        firebaseInstallationService: { getFirebaseId: async () => 'fid' },
        notificationService: { name: 'notifications' },
        permissionService: {
            onGranted: (listener: (permission: string) => void) => {
                mockGrantListeners.add(listener);
                return () => mockGrantListeners.delete(listener);
            },
        },
        preferenceService: { get: async () => null, set: async () => undefined },
    },
}));
jest.mock('./nativeRuntimeHost', () => ({
    createNativeRuntimeHost: (host: typeof mockHost) => {
        mockHost = host;
        return { onSessionEnded: jest.fn() };
    },
}));
jest.mock('./launchSessionOwner', () => ({ launchSessionOwner: jest.fn(), launchSessionOwnerChoice: jest.fn() }));
jest.mock('./restartOnSessionEnd', () => ({ restartOnSessionEnd: jest.fn() }));
jest.mock('./runtimeHold', () => ({ runtimeHold: { set: jest.fn() } }));
jest.mock('./runtimeStorageFiles', () => ({ openRuntimeStorageFiles: jest.fn() }));
jest.mock('../../../config/pushAvatars', () => ({ clearPushAvatars: jest.fn() }));

const pushOf = () => {
    mockHost?.run({});
    return mockRun.mock.calls[0][1].push;
};

describe('nativeRuntime push registration', () => {
    beforeAll(() => import('./nativeRuntime'));
    beforeEach(() => mockRun.mockClear());

    it('registers without raising the OS prompt, and has no token while notifications are off', async () => {
        mockAcquire.mockResolvedValueOnce('tok');
        await expect(pushOf().fetchDeviceToken()).resolves.toBe('tok');
        expect(mockAcquire).toHaveBeenCalledWith({ name: 'notifications' }, 'android', { prompt: false });

        mockAcquire.mockRejectedValueOnce(new Error('off'));
        await expect(pushOf().fetchDeviceToken()).resolves.toBeNull();
    });

    it('registers again once notifications are granted, and for no other permission', () => {
        const onChange = jest.fn();
        const stop = pushOf().subscribeTokenChange(onChange);

        mockGrantListeners.forEach(listener => listener('CAMERA'));
        expect(onChange).not.toHaveBeenCalled();
        mockGrantListeners.forEach(listener => listener('NOTIFICATIONS'));
        expect(onChange).toHaveBeenCalledTimes(1);

        stop();
        expect(mockGrantListeners.size).toBe(0);
    });
});
