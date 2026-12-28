import { acquirePushToken } from './pushToken';

const notifications = {
    requestPermission: jest.fn(async () => true),
    isPermitted: jest.fn(async () => true),
    registerAPNs: jest.fn(async () => undefined),
    getAPNSToken: jest.fn(async () => 'apns' as string | null),
    getToken: jest.fn(async () => 'fcm' as string | null),
};

beforeEach(() => jest.clearAllMocks());

describe('acquirePushToken', () => {
    it('asks for the permission when the caller does not say otherwise', async () => {
        await expect(acquirePushToken(notifications, 'android')).resolves.toBe('fcm');

        expect(notifications.requestPermission).toHaveBeenCalledTimes(1);
        expect(notifications.isPermitted).not.toHaveBeenCalled();
    });

    it('only reads the permission with prompt off, and still fetches the token once it is granted', async () => {
        await expect(acquirePushToken(notifications, 'ios', { prompt: false })).resolves.toBe('apns');

        expect(notifications.requestPermission).not.toHaveBeenCalled();
    });

    it('with prompt off fails with the refusal the web knows, however many times it runs', async () => {
        notifications.isPermitted.mockResolvedValue(false);

        for (let attempt = 0; attempt < 5; attempt += 1) {
            await expect(acquirePushToken(notifications, 'android', { prompt: false })).rejects.toThrow(
                'Notification permission denied.'
            );
        }

        expect(notifications.requestPermission).not.toHaveBeenCalled();
        expect(notifications.getToken).not.toHaveBeenCalled();
    });
});
