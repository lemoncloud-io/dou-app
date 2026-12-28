import type { LocalBannerRequest, NotificationContent, ReceivedNotification } from '@chatic/ports';

export type NotificationInfo = NotificationContent;

export type FetchFcmTokenPayload = {
    prompt?: boolean;
};

export type DeleteFcmTokenPayload = {};

export type FetchBadgeCountPayload = {};

export type OnFetchFcmTokenPayload = {
    token: string;
};

export type OnDeleteFcmTokenPayload = {
    success: boolean;
};

export type OnNotificationPayload = ReceivedNotification;

export type SetBadgeCountPayload = {
    count: number;
    overlayIconDataUrl?: string;
};

export type OnFetchBadgeCountPayload = {
    count: number;
};

export type FetchBadgeBasePayload = {};

export type OnFetchBadgeBasePayload = {
    base: number | null;
};

export type OnSetBadgeCountPayload = {
    success: boolean;
};

export type ClearRoomNotificationsPayload = {
    cid: string;
    channelId: string;
};

export type OnClearRoomNotificationsPayload = {
    success: boolean;
};

export type ShowNotificationPayload = LocalBannerRequest;

export type OnShowNotificationPayload = {
    success: boolean;
};

export type PushCloudMarkRecord = {
    cid?: string;
    uid?: string;
    channelId?: string;
    sid?: string;
    channelName?: string;
};

export type FetchPushMarksPayload = {};

export type OnFetchPushMarksPayload = {
    marks: PushCloudMarkRecord[];
};
