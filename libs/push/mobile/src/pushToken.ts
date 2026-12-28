import type { INotificationService } from './types';

export interface AcquirePushTokenOptions {
    prompt?: boolean;
}

export const acquirePushToken = async (
    notifications: Pick<
        INotificationService,
        'requestPermission' | 'isPermitted' | 'registerAPNs' | 'getAPNSToken' | 'getToken'
    >,
    os: string,
    { prompt = true }: AcquirePushTokenOptions = {}
): Promise<string> => {
    const permitted = prompt ? await notifications.requestPermission() : await notifications.isPermitted();
    if (!permitted) throw new Error('Notification permission denied.');
    let token: string | null;
    if (os === 'ios') {
        await notifications.registerAPNs();
        token = await notifications.getAPNSToken();
    } else {
        token = await notifications.getToken();
    }
    if (!token) throw new Error('Failed to generate FCM Token');
    return token;
};
