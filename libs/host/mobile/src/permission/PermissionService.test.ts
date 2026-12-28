import { check, checkNotifications, request, requestNotifications } from 'react-native-permissions';

import { Platform } from 'react-native';

import { PermissionService } from './PermissionService';

jest.mock('react-native', () => ({
    Platform: {
        OS: 'ios',
        Version: '17.0',
        select: <T>(options: { ios?: T; default?: T }): T | undefined => options.ios ?? options.default,
    },
}));

jest.mock('react-native-permissions', () => ({
    check: jest.fn(),
    checkNotifications: jest.fn(),
    request: jest.fn(),
    requestNotifications: jest.fn(),
    PERMISSIONS: {
        IOS: { CONTACTS: 'ios.contacts', CAMERA: 'ios.camera', PHOTO_LIBRARY: 'ios.photo', MICROPHONE: 'ios.mic' },
        ANDROID: {
            READ_CONTACTS: 'and.contacts',
            CAMERA: 'and.camera',
            READ_MEDIA_IMAGES: 'and.images',
            READ_MEDIA_VISUAL_USER_SELECTED: 'and.partial',
        },
    },
    RESULTS: {
        GRANTED: 'granted',
        LIMITED: 'limited',
        DENIED: 'denied',
        BLOCKED: 'blocked',
        UNAVAILABLE: 'unavailable',
    },
}));

const logger = { error: jest.fn(), info: jest.fn(), debug: jest.fn(), warn: jest.fn() } as never;

describe('PermissionService check', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('treats LIMITED photo library access as granted', async () => {
        (check as jest.Mock).mockResolvedValue('limited');
        const service = new PermissionService(logger);

        await expect(service.check('PHOTO_LIBRARY')).resolves.toBe(true);
    });

    it('grants GRANTED access', async () => {
        (check as jest.Mock).mockResolvedValue('granted');
        const service = new PermissionService(logger);

        await expect(service.check('PHOTO_LIBRARY')).resolves.toBe(true);
    });

    it('still denies DENIED access', async () => {
        (check as jest.Mock).mockResolvedValue('denied');
        const service = new PermissionService(logger);

        await expect(service.check('PHOTO_LIBRARY')).resolves.toBe(false);
    });

    it('still denies BLOCKED access', async () => {
        (check as jest.Mock).mockResolvedValue('blocked');
        const service = new PermissionService(logger);

        await expect(service.check('PHOTO_LIBRARY')).resolves.toBe(false);
    });
});

describe('PermissionService status', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it.each([
        ['granted', 'GRANTED'],
        ['limited', 'GRANTED'],
        ['denied', 'DENIED'],
        ['blocked', 'BLOCKED'],
        ['unavailable', 'UNAVAILABLE'],
    ])('reads %s as %s without asking', async (result, status) => {
        (check as jest.Mock).mockResolvedValue(result);
        const service = new PermissionService(logger);

        await expect(service.status('CAMERA')).resolves.toBe(status);
        expect(request).not.toHaveBeenCalled();
    });

    it('reads a failed check as askable', async () => {
        (check as jest.Mock).mockRejectedValue(new Error('boom'));
        const service = new PermissionService(logger);

        await expect(service.status('MICROPHONE')).resolves.toBe('DENIED');
    });
});

describe('PermissionService request', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('reports LIMITED access as GRANTED', async () => {
        (request as jest.Mock).mockResolvedValue('limited');
        const service = new PermissionService(logger);

        await expect(service.request('PHOTO_LIBRARY')).resolves.toBe('GRANTED');
    });

    it('reports a denial the OS will prompt for again as DENIED', async () => {
        (request as jest.Mock).mockResolvedValue('denied');
        const service = new PermissionService(logger);

        await expect(service.request('CAMERA')).resolves.toBe('DENIED');
    });

    it('reports BLOCKED from the request answer without a separate check', async () => {
        (request as jest.Mock).mockResolvedValue('blocked');
        (check as jest.Mock).mockResolvedValue('denied');
        const service = new PermissionService(logger);

        await expect(service.request('CAMERA')).resolves.toBe('BLOCKED');
    });

    it('reports blocked notifications as BLOCKED', async () => {
        (requestNotifications as jest.Mock).mockResolvedValue({ status: 'blocked' });
        const service = new PermissionService(logger);

        await expect(service.request('NOTIFICATIONS')).resolves.toBe('BLOCKED');
    });

    it('reports DENIED when the request throws', async () => {
        (request as jest.Mock).mockRejectedValue(new Error('boom'));
        const service = new PermissionService(logger);

        await expect(service.request('CAMERA')).resolves.toBe('DENIED');
    });
});

describe('PermissionService read', () => {
    const platform = Platform as unknown as { OS: string; Version: string | number };
    const on = (OS: string, Version: string | number) => Object.assign(platform, { OS, Version });
    const answers = (results: Record<string, string>) =>
        (check as jest.Mock).mockImplementation(async (permission: string) => results[permission] ?? 'denied');

    beforeEach(() => jest.clearAllMocks());
    afterEach(() => on('ios', '17.0'));

    it.each([
        ['granted', 'GRANTED'],
        ['limited', 'LIMITED'],
        ['denied', 'DENIED'],
        ['blocked', 'BLOCKED'],
        ['unavailable', 'UNAVAILABLE'],
    ])('reads %s as %s without asking', async (result, status) => {
        (check as jest.Mock).mockResolvedValue(result);
        (checkNotifications as jest.Mock).mockResolvedValue({ status: result });
        const service = new PermissionService(logger);

        await expect(service.read('PHOTO_LIBRARY')).resolves.toBe(status);
        await expect(service.read('NOTIFICATIONS')).resolves.toBe(status);
        expect(request).not.toHaveBeenCalled();
        expect(requestNotifications).not.toHaveBeenCalled();
    });

    it('passes a failed read on instead of guessing a status', async () => {
        (check as jest.Mock).mockRejectedValue(new Error('boom'));

        await expect(new PermissionService(logger).read('CAMERA')).rejects.toThrow('boom');
    });

    it.each([
        [32, 'BLOCKED'],
        [33, 'DENIED'],
    ])('reads notifications turned off on Android API %s as %s', async (version, status) => {
        on('android', version);
        (checkNotifications as jest.Mock).mockResolvedValue({ status: 'denied' });

        await expect(new PermissionService(logger).read('NOTIFICATIONS')).resolves.toBe(status);
    });

    it.each([
        [34, 'LIMITED'],
        [33, 'DENIED'],
    ])('reads photos picked one by one on Android API %s as %s', async (version, status) => {
        on('android', version);
        answers({ 'and.partial': 'granted' });

        await expect(new PermissionService(logger).read('PHOTO_LIBRARY')).resolves.toBe(status);
    });

    it('answers a photo request GRANTED when the person picked some photos on Android 14', async () => {
        on('android', 34);
        (request as jest.Mock).mockResolvedValue('denied');
        answers({ 'and.partial': 'granted' });

        await expect(new PermissionService(logger).request('PHOTO_LIBRARY')).resolves.toBe('GRANTED');
    });
});

describe('PermissionService onGranted', () => {
    beforeEach(() => jest.clearAllMocks());

    it('tells listeners which permission was granted, until they leave, and stays quiet on a refusal', async () => {
        const service = new PermissionService(logger);
        const listener = jest.fn();
        const leave = service.onGranted(listener);

        (requestNotifications as jest.Mock).mockResolvedValueOnce({ status: 'blocked' });
        await service.request('NOTIFICATIONS');
        expect(listener).not.toHaveBeenCalled();

        (requestNotifications as jest.Mock).mockResolvedValue({ status: 'granted' });
        await service.request('NOTIFICATIONS');
        expect(listener).toHaveBeenCalledWith('NOTIFICATIONS');

        leave();
        await service.request('NOTIFICATIONS');
        expect(listener).toHaveBeenCalledTimes(1);
    });
});
