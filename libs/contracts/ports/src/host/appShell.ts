import type { PermissionStatus } from './media';
import type { HostKind, HostOs, ShellOrBrowser } from './ports';

export type HapticKind = 'selection' | 'impact' | 'success' | 'warning' | 'error';

export type PreferenceKey =
    | 'isFirstRun'
    | 'theme'
    | 'language'
    | 'debugSettings'
    | 'blurLastMessage'
    | 'pushRegistration';

export type DevicePermissionKind = 'NOTIFICATIONS' | 'MICROPHONE' | 'CAMERA' | 'PHOTO_LIBRARY' | 'CONTACTS';

export type DevicePermissionStatus = PermissionStatus | 'LIMITED';

export type SettingsTarget = 'app' | 'notifications';

export type AppIconOption = {
    id: string | null;
    label: string;
};

export type SelfUpdateStatus = {
    status: 'available' | 'downloading' | 'downloaded' | 'error';
    version?: string;
    percent?: number;
    message?: string;
};

export interface AppShellPort {
    readonly kind: HostKind;
    readonly os: HostOs;
    readonly ownsWindow: boolean;
    readonly reportsKeyboardHeight: boolean;
    readonly haptics: AppShellHaptics | null;
    readonly preferences: ShellPreferenceStore | null;
    readonly backGesture: ShellBackGesture | null;
    readonly iconBadge: IconBadge | null;
    readonly dockBadge: PaintableDockBadge | null;
    readonly appIcon: AlternateAppIcon | null;
    readonly storeUpdate: StoreUpdate | null;
    readonly selfUpdate: SelfUpdate | null;
    readonly systemSettings: SystemSettingsPage | null;
    readonly permissions: DevicePermissions | null;
}

export interface AppShellHaptics {
    play(kind: HapticKind): void;
}

export interface ShellPreferenceStore {
    save(key: PreferenceKey, value: unknown): Promise<void>;
    read(key: PreferenceKey): Promise<unknown>;
}

export interface ShellBackGesture {
    readonly edgeSwipe: ShellOrBrowser;
    setCanGoBack(canGoBack: boolean): void;
}

export interface IconBadge {
    read(): Promise<number | null>;
    set(count: number): void;
    clearRoom(cid: string, channelId: string): void;
}

export interface PaintableDockBadge {
    set(count: number, overlayIconDataUrl?: string): Promise<unknown>;
}

export interface AlternateAppIcon {
    current(): Promise<{ iconName: string; supported: boolean } | null>;
    options(): Promise<AppIconOption[] | null>;
    change(iconName: string | null): Promise<{ iconName: string | undefined } | null>;
}

export interface StoreUpdate {
    check(): Promise<{ updateAvailable: boolean; latestVersion: string }>;
    openStore(): void;
}

export interface SystemSettingsPage {
    open(target?: SettingsTarget): void;
}

export interface DevicePermissions {
    readonly asksOnce: boolean;
    status(kind: DevicePermissionKind): Promise<DevicePermissionStatus | null>;
    request(kind: DevicePermissionKind): Promise<PermissionStatus | null>;
}

export interface SelfUpdate {
    onStatus(listener: (status: SelfUpdateStatus) => void): () => void;
    startDownload(): void;
    restart(): void;
}
