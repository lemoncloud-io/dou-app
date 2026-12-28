import Contacts from 'react-native-contacts';
import { Linking, NativeModules, PermissionsAndroid, Platform } from 'react-native';
import { openSettings } from 'react-native-permissions';

import { DeviceService } from './DeviceService';

jest.mock('react-native', () => ({
    Linking: { openURL: jest.fn(), openSettings: jest.fn() },
    NativeModules: {},
    PermissionsAndroid: {
        check: jest.fn(),
        request: jest.fn(),
        PERMISSIONS: { READ_CONTACTS: 'READ_CONTACTS' },
        RESULTS: { GRANTED: 'granted', DENIED: 'denied' },
    },
    Platform: { OS: 'ios' },
    Share: { share: jest.fn() },
}));
jest.mock('react-native-image-picker', () => ({ launchCamera: jest.fn(), launchImageLibrary: jest.fn() }));
jest.mock('@react-native-documents/picker', () => ({ pick: jest.fn(), types: {} }));
jest.mock('react-native-permissions', () => ({ openSettings: jest.fn() }));
jest.mock('react-native-contacts', () => ({
    __esModule: true,
    default: { getAllWithoutPhotos: jest.fn(), checkPermission: jest.fn() },
}));

const getAll = Contacts.getAllWithoutPhotos as jest.Mock;
const checkPermission = Contacts.checkPermission as jest.Mock;

const contact = (name: Partial<{ displayName: string; givenName: string; familyName: string }>) =>
    ({ displayName: null, givenName: null, familyName: '', ...name }) as never;

describe('DeviceService.getContacts — 부분 결과 기록', () => {
    const logger = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() };
    let service: DeviceService;

    beforeEach(() => {
        jest.clearAllMocks();
        service = new DeviceService(logger as never);
    });

    it('전부 이름이 있으면 모양을 info로 남긴다', async () => {
        getAll.mockResolvedValue([contact({ displayName: '가' }), contact({ givenName: '나' })]);

        await service.getContacts();

        expect(logger.info).toHaveBeenCalledWith('DEVICE', 'contacts read — 2/2 named', {
            observation: 'contacts-shape',
            total: 2,
            named: 2,
            nameless: 0,
        });
        expect(logger.warn).not.toHaveBeenCalled();
    });

    it('이름 없는 항목이 있으면 warn으로 올린다', async () => {
        getAll.mockResolvedValue([contact({ displayName: '가' }), contact({}), contact({})]);

        await service.getContacts();

        expect(logger.warn).toHaveBeenCalledWith('DEVICE', 'contacts read — 1/3 named', {
            observation: 'contacts-shape',
            total: 3,
            named: 1,
            nameless: 2,
        });
    });

    it('성만 있어도 이름 있는 것으로 센다', async () => {
        getAll.mockResolvedValue([contact({ familyName: '김' })]);

        await service.getContacts();

        expect(logger.info).toHaveBeenCalledWith('DEVICE', 'contacts read — 1/1 named', expect.anything());
    });

    it('이름·번호 원문은 엔트리에 싣지 않는다', async () => {
        getAll.mockResolvedValue([contact({ displayName: '비밀연락처' })]);

        await service.getContacts();

        expect(JSON.stringify(logger.info.mock.calls)).not.toContain('비밀연락처');
    });

    it('빈 목록도 모양을 남긴다 — 권한과 데이터 문제를 가르는 값이다', async () => {
        getAll.mockResolvedValue([]);

        await service.getContacts();

        expect(logger.info).toHaveBeenCalledWith('DEVICE', 'contacts read — 0/0 named', {
            observation: 'contacts-shape',
            total: 0,
            named: 0,
            nameless: 0,
        });
    });

    it('조회가 실패하면 모양을 남기지 않고 error로 던진다', async () => {
        getAll.mockRejectedValue(new Error('boom'));

        await expect(service.getContacts()).rejects.toThrow('boom');
        expect(logger.error).toHaveBeenCalledWith('DEVICE', 'Failed to get contacts', expect.any(Error));
        expect(logger.info).not.toHaveBeenCalled();
        expect(logger.warn).not.toHaveBeenCalled();
    });
});

describe('DeviceService.getContacts — permission travels with the list (iOS)', () => {
    const logger = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() };
    let service: DeviceService;

    beforeEach(() => {
        jest.clearAllMocks();
        service = new DeviceService(logger as never);
    });

    it('reports a successful read as granted without querying the status', async () => {
        getAll.mockResolvedValue([contact({ displayName: '가' })]);

        await expect(service.getContacts()).resolves.toEqual({ contacts: [expect.anything()], permission: 'granted' });
        expect(checkPermission).not.toHaveBeenCalled();
    });

    it('reads a denied rejection as a refusal without querying the status', async () => {
        getAll.mockRejectedValue(new Error('denied'));

        await expect(service.getContacts()).resolves.toEqual({ contacts: [], permission: 'denied' });
        expect(checkPermission).not.toHaveBeenCalled();
        expect(logger.warn).toHaveBeenCalledWith('DEVICE', 'Read contacts permission denied');
        expect(logger.error).not.toHaveBeenCalled();
    });

    it('still throws any other rejection', async () => {
        getAll.mockRejectedValue(new Error('undefined'));

        await expect(service.getContacts()).rejects.toThrow('undefined');
        expect(checkPermission).not.toHaveBeenCalled();
        expect(logger.error).toHaveBeenCalledWith('DEVICE', 'Failed to get contacts', expect.any(Error));
    });
});

describe('DeviceService.getContacts — permission travels with the list (Android)', () => {
    const logger = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() };
    const check = PermissionsAndroid.check as jest.Mock;
    const request = PermissionsAndroid.request as jest.Mock;
    let service: DeviceService;

    beforeEach(() => {
        jest.clearAllMocks();
        (Platform as { OS: string }).OS = 'android';
        getAll.mockResolvedValue([]);
        service = new DeviceService(logger as never);
    });

    afterEach(() => {
        (Platform as { OS: string }).OS = 'ios';
    });

    it('reports an empty address book as granted, not as a denial', async () => {
        check.mockResolvedValue(true);

        await expect(service.getContacts()).resolves.toEqual({ contacts: [], permission: 'granted' });
        expect(checkPermission).not.toHaveBeenCalled();
    });

    it('reports a refused prompt as denied without reading', async () => {
        check.mockResolvedValue(false);
        request.mockResolvedValue('denied');

        await expect(service.getContacts()).resolves.toEqual({ contacts: [], permission: 'denied' });
        expect(getAll).not.toHaveBeenCalled();
    });
});

describe('DeviceService.openPhotoLibrary — cancel stays empty, denial rejects', () => {
    const { launchImageLibrary } = jest.requireMock('react-native-image-picker') as {
        launchImageLibrary: jest.Mock;
    };
    const logger = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() };
    let service: DeviceService;

    beforeEach(() => {
        jest.clearAllMocks();
        service = new DeviceService(logger as never);
    });

    it('resolves an empty pick when the reader dismisses the picker', async () => {
        launchImageLibrary.mockImplementation((_opts: unknown, cb: (r: unknown) => void) => cb({ didCancel: true }));

        await expect(service.openPhotoLibrary()).resolves.toEqual([]);
    });

    it('rejects when the OS reports a permission denial', async () => {
        launchImageLibrary.mockImplementation((_opts: unknown, cb: (r: unknown) => void) =>
            cb({ errorCode: 'permission', errorMessage: 'Photo library permission denied' })
        );

        await expect(service.openPhotoLibrary()).rejects.toThrow('Photo library permission denied');
    });
});

describe('DeviceService.openSettings', () => {
    const logger = { error: jest.fn(), info: jest.fn(), warn: jest.fn(), debug: jest.fn() };
    const service = new DeviceService(logger as never);
    const openAppPage = Linking.openSettings as jest.Mock;
    const openPage = openSettings as jest.Mock;

    beforeEach(() => {
        jest.clearAllMocks();
        openAppPage.mockResolvedValue(undefined);
        openPage.mockResolvedValue(undefined);
    });

    it('opens the app page by default', async () => {
        await expect(service.openSettings()).resolves.toBe(true);

        expect(openAppPage).toHaveBeenCalledTimes(1);
        expect(openPage).not.toHaveBeenCalled();
    });

    it('opens the notification page when asked for it', async () => {
        await expect(service.openSettings('notifications')).resolves.toBe(true);

        expect(openPage).toHaveBeenCalledWith('notifications');
        expect(openAppPage).not.toHaveBeenCalled();
    });

    it('falls back to the app page when the notification page does not open', async () => {
        openPage.mockRejectedValue(new Error('no page'));

        await expect(service.openSettings('notifications')).resolves.toBe(true);

        expect(openAppPage).toHaveBeenCalledTimes(1);
    });

    describe('on a build that can open a fresh settings page', () => {
        const open = jest.fn();

        beforeEach(() => {
            open.mockResolvedValue(true);
            NativeModules.AppSettings = { open };
        });

        afterEach(() => {
            delete NativeModules.AppSettings;
        });

        it.each(['app', 'notifications'] as const)('opens the %s page there alone', async target => {
            await expect(service.openSettings(target)).resolves.toBe(true);

            expect(open).toHaveBeenCalledWith(target);
            expect(openPage).not.toHaveBeenCalled();
            expect(openAppPage).not.toHaveBeenCalled();
        });

        it('opens the page the usual way when that fails', async () => {
            open.mockRejectedValue(new Error('no activity'));

            await expect(service.openSettings('notifications')).resolves.toBe(true);

            expect(openPage).toHaveBeenCalledWith('notifications');
        });
    });
});
