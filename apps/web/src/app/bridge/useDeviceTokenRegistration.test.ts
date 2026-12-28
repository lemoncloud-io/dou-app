import { renderHook } from '@testing-library/react';

let mockDeviceToken: { fetch: () => Promise<string | null> } | null = null;

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        push: {
            useDeviceTokenRegistration: jest.fn(),
            get deviceToken() {
                return mockDeviceToken;
            },
        },
    })
);

jest.mock('./appBridge', () => ({
    appBridge: {
        fetchFcmToken: jest.fn(),
    },
}));

import { runtime } from '@chatic/runtime-react';
import { resetHostProfileForTests } from '@chatic/bridge-client';
import { logger } from '@chatic/logger';

import { appBridge } from './appBridge';
import { permissionGrants } from './permissionGrants';
import { useDeviceTokenRegistration } from './useDeviceTokenRegistration';

const mockRuntimeHook = runtime.push.useDeviceTokenRegistration as jest.Mock;
const mockFetch = jest.fn<Promise<string | null>, []>();

const lastDelegate = () => mockRuntimeHook.mock.calls[mockRuntimeHook.mock.calls.length - 1][0];

describe('useDeviceTokenRegistration, the delegate built from the push port', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        delete window.CHATIC_APP_PLATFORM;
        resetHostProfileForTests();
        mockDeviceToken = { fetch: mockFetch };
        mockFetch.mockResolvedValue('tok-123');
    });

    it('hands over no delegate where the port has no device token', () => {
        window.CHATIC_APP_PLATFORM = 'ios';
        mockDeviceToken = null;

        renderHook(() => useDeviceTokenRegistration());

        expect(mockRuntimeHook).toHaveBeenLastCalledWith(null);
    });

    it('hands over no delegate where the shell injected no platform', () => {
        renderHook(() => useDeviceTokenRegistration());

        expect(mockRuntimeHook).toHaveBeenLastCalledWith(null);
    });

    it('registers again the moment notifications are allowed, and for no other permission', () => {
        window.CHATIC_APP_PLATFORM = 'ios';
        renderHook(() => useDeviceTokenRegistration());
        const onChange = jest.fn();
        const stop = lastDelegate().subscribeTokenChange(onChange);

        permissionGrants.announce('CAMERA');
        expect(onChange).not.toHaveBeenCalled();
        permissionGrants.announce('NOTIFICATIONS');
        expect(onChange).toHaveBeenCalledTimes(1);

        stop();
        permissionGrants.announce('NOTIFICATIONS');
        expect(onChange).toHaveBeenCalledTimes(1);
    });

    it('hands over a delegate with the platform and application in the app', () => {
        window.CHATIC_APP_PLATFORM = 'ios';

        renderHook(() => useDeviceTokenRegistration());

        expect(lastDelegate()).toEqual(
            expect.objectContaining({
                platform: 'ios',
                application: 'chatic',
            })
        );
        expect(lastDelegate().installId).toBeUndefined();
    });

    it("resolves the delegate's token from the port", async () => {
        window.CHATIC_APP_PLATFORM = 'android';

        renderHook(() => useDeviceTokenRegistration());

        await expect(lastDelegate().fetchDeviceToken()).resolves.toBe('tok-123');
        expect(mockFetch).toHaveBeenCalledTimes(1);
        expect(appBridge.fetchFcmToken).not.toHaveBeenCalled();
    });

    it('resolves null when the port has no token', async () => {
        window.CHATIC_APP_PLATFORM = 'android';
        mockFetch.mockResolvedValue(null);

        renderHook(() => useDeviceTokenRegistration());

        await expect(lastDelegate().fetchDeviceToken()).resolves.toBeNull();
    });

    it('resolves null when the token request fails, leaving the retry to the runtime', async () => {
        window.CHATIC_APP_PLATFORM = 'android';
        mockFetch.mockRejectedValue(new Error('permission denied'));

        renderHook(() => useDeviceTokenRegistration());

        await expect(lastDelegate().fetchDeviceToken()).resolves.toBeNull();
    });

    it('stays silent when the person turned notifications off', async () => {
        window.CHATIC_APP_PLATFORM = 'ios';
        const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
        mockFetch.mockRejectedValue(Object.assign(new Error('Notification permission denied.'), { code: 'FCM_ERROR' }));
        renderHook(() => useDeviceTokenRegistration());

        await expect(lastDelegate().fetchDeviceToken()).resolves.toBeNull();

        expect(warn).not.toHaveBeenCalled();
        warn.mockRestore();
    });

    it('logs the first of consecutive failures, and again after the token was read once', async () => {
        window.CHATIC_APP_PLATFORM = 'android';
        const warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
        const failure = new Error('no token');
        mockFetch
            .mockRejectedValueOnce(failure)
            .mockRejectedValueOnce(failure)
            .mockResolvedValueOnce('tok-123')
            .mockRejectedValueOnce(failure);
        renderHook(() => useDeviceTokenRegistration());
        const { fetchDeviceToken } = lastDelegate();

        await fetchDeviceToken();
        await fetchDeviceToken();
        expect(warn.mock.calls).toEqual([['notification.token_fetch_failed', expect.any(String), { error: failure }]]);

        await fetchDeviceToken();
        await fetchDeviceToken();
        expect(warn).toHaveBeenCalledTimes(2);
        warn.mockRestore();
    });
});
