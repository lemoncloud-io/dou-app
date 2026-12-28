import type { PushAvatarStore } from './PushAvatarStore';
import type * as PushAvatarModule from './index';

const mockRn = {
    AppState: { currentState: 'active', addEventListener: jest.fn() },
    NativeModules: {},
    Platform: { OS: 'ios' },
};
const mockFiles = new Map<string, string>();
const mockEngine = {
    session: { snapshot: () => ({ uidByCloud: { c1: 'me' } as Record<string, string> }) },
    connection: {
        slots: [] as string[],
        listener: null as (() => void) | null,
        snapshot: () => ({ verifiedSlots: mockEngine.connection.slots }),
        subscribe: (listener: () => void) => {
            mockEngine.connection.listener = listener;
            return () => undefined;
        },
    },
    data: {
        cloudRepositories: jest.fn((cid: string) => ({
            chat: { readUpload: ({ id }: { id: string }) => mockRead(cid, id) },
        })),
    },
};
const mockRead = jest.fn(async (cid: string, id: string) => ({ url: `signed:${cid}/${id}` }));
const mockOwner = jest.fn(() => 'native');
const mockWarn = jest.fn();

jest.mock('react-native', () => mockRn);
jest.mock('@chatic/logger', () => ({ logger: { warn: mockWarn } }));
jest.mock('../runtime/launchSessionOwner', () => ({ launchSessionOwner: () => mockOwner() }));
jest.mock('../runtime/nativeRuntime', () => ({ nativeRuntimeHost: { engine: () => mockEngine } }));
jest.mock('./downloadPushAvatar', () => ({
    downloadPushAvatar: async (address: string) => ({ status: 200, base64: Buffer.from(address).toString('base64') }),
}));
jest.mock('@dr.pogodin/react-native-fs', () => ({
    DocumentDirectoryPath: '/data/user/0/app/files',
    pathForGroup: async () => '/group',
    exists: async (path: string) => mockFiles.has(path),
    mkdir: async () => undefined,
    readFile: async (path: string, encoding: 'base64' | 'utf8') =>
        Buffer.from(mockFiles.get(path) ?? '').toString(encoding),
    writeFile: async (path: string, body: string, encoding: 'base64' | 'utf8') => {
        mockFiles.set(path, Buffer.from(body, encoding).toString());
    },
    moveFile: async (from: string, to: string) => {
        mockFiles.set(to, mockFiles.get(from) ?? '');
        mockFiles.delete(from);
    },
    unlink: async (path: string) => void mockFiles.delete(path),
}));

const settle = () => jest.advanceTimersByTimeAsync(PUSH_AVATAR_RECEIVE_DELAY_MS);
const PUSH_AVATAR_RECEIVE_DELAY_MS = 3_000;
const face = { sid: 's1', userId: 'u2', uploadId: '7' };

const openModule = () => {
    let opened: typeof PushAvatarModule | null = null;
    jest.isolateModules(() => {
        opened = require('./index') as typeof PushAvatarModule;
    });
    if (!opened) throw new Error('not loaded');
    return opened as typeof PushAvatarModule;
};

const openStore = (): PushAvatarStore => {
    const store = openModule().pushAvatarStore();
    if (!store) throw new Error('no store on this platform');
    return store;
};

describe('pushAvatarStore on the device', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        jest.clearAllMocks();
        mockFiles.clear();
        mockRn.Platform.OS = 'ios';
        mockEngine.connection.slots = ['c1'];
        mockOwner.mockReturnValue('native');
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('lets the reads of the screen go first', async () => {
        await openStore().put('c1', 'me', [face]);
        await jest.advanceTimersByTimeAsync(PUSH_AVATAR_RECEIVE_DELAY_MS - 1);
        expect(mockRead).not.toHaveBeenCalled();
        await jest.advanceTimersByTimeAsync(1);
        expect(mockRead).toHaveBeenCalledTimes(1);
    });

    describe('the sync at launch', () => {
        const launch = async () => {
            const execute = jest.fn(async (_sql: string, _params: unknown[]) => ({
                rows: [{ cid: 'c1', uid: 'me', data: JSON.stringify(face) }],
            }));
            const pushAvatar = openModule();
            pushAvatar.startPushAvatarSync({
                vaultValues: async () => ({ 'chatic-relay-token': JSON.stringify({ uid: 'me' }) }),
                engineUids: () => [],
                database: () => ({ execute }) as never,
            });
            await jest.advanceTimersByTimeAsync(pushAvatar.PUSH_AVATAR_SYNC_START_DELAY_MS);
            return execute;
        };

        it('receives the uploads of cached rows', async () => {
            await launch();
            expect([...mockFiles.values()].sort()).toEqual(['7', 'signed:c1/7']);
        });

        it('leaves the photos of the rows in the database on Android', async () => {
            mockRn.Platform.OS = 'android';
            const execute = await launch();
            expect(execute.mock.calls[0][0]).toContain(`json_extract(data, '$.uploadId')`);
            expect(execute.mock.calls[0][0]).not.toContain('uid, data FROM');
            expect([...mockFiles.values()].sort()).toEqual(['7', 'signed:c1/7']);
        });

        it('reads no rows on Android while the page owns the session', async () => {
            mockRn.Platform.OS = 'android';
            mockOwner.mockReturnValue('web');
            expect(await launch()).not.toHaveBeenCalled();
        });
    });

    it.each([
        ['ios', /^\/group\/push-avatars\//],
        ['android', /^\/data\/user\/0\/app\/no_backup\/push-avatars\//],
    ])('receives a changed photo through the engine on %s', async (platform, folder) => {
        mockRn.Platform.OS = platform;
        await openStore().put('c1', 'me', [face]);
        await settle();
        const [file, mark] = [...mockFiles.keys()].sort();
        expect(file).toMatch(folder);
        expect(mockFiles.get(file)).toBe('signed:c1/7');
        expect(mark).toBe(`${file}.upload`);
        expect(mockFiles.get(mark)).toBe('7');
    });

    it('waits for the connection of that cloud', async () => {
        mockEngine.connection.slots = [];
        await openStore().put('c1', 'me', [face]);
        await settle();
        expect(mockRead).not.toHaveBeenCalled();

        mockEngine.connection.slots = ['c1'];
        mockEngine.connection.listener?.();
        await settle();
        expect(mockFiles.size).toBe(2);
    });

    it('does not read with another account of the same cloud', async () => {
        await openStore().put('c1', 'other', [face]);
        await settle();
        expect(mockRead).not.toHaveBeenCalled();
    });

    it('reads nothing while the page owns the session', async () => {
        mockOwner.mockReturnValue('web');
        await openStore().put('c1', 'me', [face]);
        await settle();
        expect(mockRead).not.toHaveBeenCalled();
    });

    it('never logs or stores the signed address beyond the photo itself', async () => {
        mockRead.mockRejectedValueOnce(new Error('failed for https://signed.example/secret'));
        await openStore().put('c1', 'me', [face]);
        await settle();
        expect(JSON.stringify(mockWarn.mock.calls)).not.toContain('signed.example');
        expect(mockFiles.size).toBe(0);
    });
});
