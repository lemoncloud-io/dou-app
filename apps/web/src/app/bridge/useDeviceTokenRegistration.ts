import { useMemo } from 'react';

import { runtime } from '@chatic/runtime-react';
import { hostProfile } from '@chatic/bridge-client';
import { logger } from '@chatic/logger';

import { appBridge } from './appBridge';
import { permissionGrants } from './permissionGrants';

const APPLICATION = 'chatic';
const RECORD_PREFERENCE_KEY = 'pushRegistration' as const;
const PERMISSION_DENIED_MESSAGE = 'Notification permission denied.';

const isPermissionDenied = (error: unknown): boolean =>
    (error as { message?: unknown } | null)?.message === PERMISSION_DENIED_MESSAGE;

const nativeRecordMirror: runtime.push.DeviceTokenDelegate['nativeRecordMirror'] = {
    read: () =>
        appBridge
            .fetchPreference({ key: RECORD_PREFERENCE_KEY })
            .then(response => {
                const value = response.data?.value;
                return typeof value === 'string' ? value : null;
            })
            .catch(() => null),
    write: raw => appBridge.savePreferenceConfirmed({ key: RECORD_PREFERENCE_KEY, value: raw }).then(() => undefined),
};

export const useDeviceTokenRegistration = (): void => {
    const delegate = useMemo<runtime.push.DeviceTokenDelegate | null>(() => {
        const deviceToken = runtime.push.deviceToken;
        const platform = hostProfile().globals.CHATIC_APP_PLATFORM;
        if (!deviceToken || !platform) return null;
        let failing = false;
        const fetchDeviceToken = async (): Promise<string | null> => {
            try {
                const token = await deviceToken.fetch();
                failing = false;
                return token;
            } catch (error) {
                if (isPermissionDenied(error)) return null;
                if (!failing) {
                    logger.warn('notification.token_fetch_failed', 'The push device token could not be read', {
                        error,
                    });
                }
                failing = true;
                return null;
            }
        };
        return {
            fetchDeviceToken,
            platform,
            application: APPLICATION,
            nativeRecordMirror,
            subscribeTokenChange: onChange =>
                permissionGrants.subscribe(kind => {
                    if (kind === 'NOTIFICATIONS') onChange();
                }),
        };
    }, []);

    runtime.push.useDeviceTokenRegistration(delegate);
};
