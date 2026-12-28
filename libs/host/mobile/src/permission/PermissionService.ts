import { Platform } from 'react-native';
import {
    check,
    checkNotifications,
    PERMISSIONS,
    request,
    requestNotifications,
    RESULTS,
    type Permission,
    type PermissionStatus as PermissionResult,
} from 'react-native-permissions';
import type { AppPermissionType, DevicePermissionType, IPermissionService, RequestedPermissionStatus } from './types';
import type { DevicePermissionStatus, PermissionStatus } from '@chatic/bridge-messages';
import type { Logger } from '@chatic/logger';

const PERMISSION_MAP: Record<Exclude<AppPermissionType, 'NOTIFICATIONS'>, Permission | null> = {
    CONTACTS: Platform.select({
        ios: PERMISSIONS.IOS.CONTACTS,
        android: PERMISSIONS.ANDROID.READ_CONTACTS,
        default: null,
    }),
    CAMERA: Platform.select({
        ios: PERMISSIONS.IOS.CAMERA,
        android: PERMISSIONS.ANDROID.CAMERA,
        default: null,
    }),
    PHOTO_LIBRARY: Platform.select({
        ios: PERMISSIONS.IOS.PHOTO_LIBRARY,
        android:
            Number(Platform.Version) >= 33
                ? PERMISSIONS.ANDROID.READ_MEDIA_IMAGES
                : PERMISSIONS.ANDROID.READ_EXTERNAL_STORAGE,
        default: null,
    }),
    MICROPHONE: Platform.select({
        ios: PERMISSIONS.IOS.MICROPHONE,
        android: PERMISSIONS.ANDROID.RECORD_AUDIO,
        default: null,
    }),
};

const toRequestedStatus = (result: PermissionResult): RequestedPermissionStatus => {
    if (result === RESULTS.GRANTED || result === RESULTS.LIMITED) return 'GRANTED';
    if (result === RESULTS.BLOCKED) return 'BLOCKED';
    return 'DENIED';
};

const toReadStatus = (result: PermissionResult): DevicePermissionStatus => {
    if (result === RESULTS.UNAVAILABLE) return 'UNAVAILABLE';
    if (result === RESULTS.LIMITED) return 'LIMITED';
    return toRequestedStatus(result);
};

const androidVersion = (): number => (Platform.OS === 'android' ? Number(Platform.Version) : 0);

const asksForNotifications = (): boolean => Platform.OS !== 'android' || androidVersion() >= 33;

const hasPartialPhotos = async (): Promise<boolean> =>
    androidVersion() >= 34 && (await check(PERMISSIONS.ANDROID.READ_MEDIA_VISUAL_USER_SELECTED)) === RESULTS.GRANTED;

export class PermissionService implements IPermissionService {
    private readonly grantListeners = new Set<(type: AppPermissionType) => void>();

    constructor(private readonly logger: Logger) {}

    onGranted(listener: (type: AppPermissionType) => void): () => void {
        this.grantListeners.add(listener);
        return () => {
            this.grantListeners.delete(listener);
        };
    }

    async check(type: AppPermissionType): Promise<boolean> {
        try {
            if (type === 'NOTIFICATIONS') {
                const { status } = await checkNotifications();
                this.logger.info('PERMISSION', `Check ${type}: ${status}`);
                return status === RESULTS.GRANTED || status === RESULTS.LIMITED;
            }

            const permission: Permission | null = PERMISSION_MAP[type];
            if (!permission) {
                this.logger.warn('PERMISSION', `Permission not supported on this platform: ${type}`);
                return true;
            }

            const result = await check(permission);
            this.logger.info('PERMISSION', `Check ${type}: ${result}`);
            return result === RESULTS.GRANTED || result === RESULTS.LIMITED;
        } catch (error) {
            this.logger.error('PERMISSION', `Check failed: ${type}`, error);
            return false;
        }
    }

    async status(type: DevicePermissionType): Promise<PermissionStatus> {
        const permission: Permission | null = PERMISSION_MAP[type];
        if (!permission) return 'GRANTED';
        try {
            const result = await check(permission);
            this.logger.info('PERMISSION', `Status ${type}: ${result}`);
            if (result === RESULTS.UNAVAILABLE) return 'UNAVAILABLE';
            return toRequestedStatus(result);
        } catch (error) {
            this.logger.error('PERMISSION', `Status failed: ${type}`, error);
            return 'DENIED';
        }
    }

    async read(type: AppPermissionType): Promise<DevicePermissionStatus> {
        const status = await this.readStatus(type);
        this.logger.info('PERMISSION', `Read ${type}: ${status}`);
        return status;
    }

    async request(type: AppPermissionType): Promise<RequestedPermissionStatus> {
        try {
            const result =
                type === 'NOTIFICATIONS'
                    ? (await requestNotifications(['alert', 'sound', 'badge'])).status
                    : await this.requestMapped(type);
            this.logger.info('PERMISSION', `Request ${type}: ${result}`);
            const status = toRequestedStatus(result);
            if (status === 'GRANTED') this.grantListeners.forEach(listener => listener(type));
            return status;
        } catch (error) {
            this.logger.error('PERMISSION', `Request failed: ${type}`, error);
            return 'DENIED';
        }
    }

    private async readStatus(type: AppPermissionType): Promise<DevicePermissionStatus> {
        if (type === 'NOTIFICATIONS') {
            const status = toReadStatus((await checkNotifications()).status);
            return status === 'DENIED' && !asksForNotifications() ? 'BLOCKED' : status;
        }
        const permission: Permission | null = PERMISSION_MAP[type];
        if (!permission) return 'UNAVAILABLE';
        const status = toReadStatus(await check(permission));
        if (type === 'PHOTO_LIBRARY' && status === 'DENIED' && (await hasPartialPhotos())) return 'LIMITED';
        return status;
    }

    private async requestMapped(type: Exclude<AppPermissionType, 'NOTIFICATIONS'>): Promise<PermissionResult> {
        const permission: Permission | null = PERMISSION_MAP[type];
        if (!permission) {
            this.logger.warn('PERMISSION', `Permission not supported on this platform: ${type}`);
            return RESULTS.GRANTED;
        }
        const result = await request(permission);
        if (type !== 'PHOTO_LIBRARY' || result === RESULTS.GRANTED || result === RESULTS.LIMITED) return result;
        return (await hasPartialPhotos()) ? RESULTS.LIMITED : result;
    }
}
