import type { PushAvatarsOptions } from '@chatic/push-mobile';

const mockRn = { NativeModules: {}, Platform: { OS: 'ios' } };
const mockCreate = jest.fn((_options: PushAvatarsOptions) => ({ clear: jest.fn() }));
const mockOwner = jest.fn(() => 'native');
const mockEngine = {};

jest.mock('react-native', () => mockRn);
jest.mock('@chatic/logger', () => ({ logger: {} }));
jest.mock('@chatic/push-mobile', () => ({
    createPushAvatars: (options: PushAvatarsOptions) => mockCreate(options),
    PUSH_AVATAR_APP_GROUP: 'group.test',
}));
jest.mock('../app/services/runtime/launchSessionOwner', () => ({ launchSessionOwner: () => mockOwner() }));
jest.mock('../app/services/runtime/nativeRuntime', () => ({ nativeRuntimeHost: { engine: () => mockEngine } }));
jest.mock('@dr.pogodin/react-native-fs', () => ({
    DocumentDirectoryPath: '/data/user/0/app/files',
    pathForGroup: async (group: string) => `/shared/${group}`,
}));

const wiredOptions = (): PushAvatarsOptions => {
    mockCreate.mockClear();
    jest.isolateModules(() => void require('./pushAvatars'));
    return mockCreate.mock.calls[0][0];
};

describe('the push avatars of the app', () => {
    it.each([
        ['ios', '/shared/group.test'],
        ['android', '/data/user/0/app/no_backup'],
    ])('keep their files where the push service reads them on %s', async (platform, folder) => {
        mockRn.Platform.OS = platform;
        expect(await wiredOptions().deviceFs().root()).toBe(folder);
    });

    it('read uploads through the engine of the app runtime', () => {
        expect(wiredOptions().uploadEngine()).toBe(mockEngine);
    });

    it('know whether the app or the page owns the session', () => {
        const { ownsSession } = wiredOptions();
        expect(ownsSession()).toBe(true);
        mockOwner.mockReturnValue('web');
        expect(ownsSession()).toBe(false);
    });
});
