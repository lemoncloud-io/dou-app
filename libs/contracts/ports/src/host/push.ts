import type { ShellOrBrowser } from './ports';

export type NotificationContent = {
    title?: string;
    body?: string;
    data?: Record<string, any>;
};

export type ReceivedNotification = {
    notification: NotificationContent;
};

export type LocalBannerRequest = {
    title: string;
    body: string;
    channelId?: string;
    deeplink?: string;
};

export interface PushPort {
    readonly kind: ShellOrBrowser;
    readonly notifications: NotificationFeed | null;
    readonly deviceToken: DeviceTokenSource | null;
    readonly tokenRenewal: DeviceTokenRenewal | null;
    readonly localBanner: LocalBanner | null;
    readonly cloudMarks: PushCloudMarks | null;
}

export interface NotificationFeed {
    onReceive(listener: (payload: ReceivedNotification) => void): () => void;
}

export interface DeviceTokenSource {
    fetch(): Promise<string | null>;
}

export interface DeviceTokenRenewal {
    onRenew(listener: () => void): () => void;
}

export type PushCloudMark = {
    cid?: string;
    uid?: string;
    channelId?: string;
    sid?: string;
    channelName?: string;
};

export interface PushCloudMarks {
    fetch(): Promise<PushCloudMark[]>;
}

export interface LocalBanner {
    present(banner: LocalBannerRequest): void;
}
