import type { AppBridgeHost } from '@chatic/bridge-host';
import type { OnRuntimeEventPayload, OnRuntimeSessionChangedPayload } from '@chatic/bridge-messages';

type EventHost = Pick<AppBridgeHost, 'pushEvent'>;

type ForwardedPush = { title?: string; body?: string; data: Record<string, string> };

export const pushDeeplink = (host: EventHost, url: string): void => {
    host.pushEvent({
        type: 'OnReceiveNotification',
        success: true,
        data: { notification: { data: { deeplink: url } } },
    });
};

export const pushFcmToken = (host: EventHost, token: string): void => {
    host.pushEvent({ type: 'OnFetchFcmToken', success: true, data: { token } });
};

export const pushFcmMessage = (host: EventHost, push: ForwardedPush): void => {
    host.pushEvent({
        type: 'OnReceiveNotification',
        success: true,
        data: { notification: { title: push.title, body: push.body, data: push.data } },
    });
};

export const pushRuntime = (
    host: EventHost,
    type: 'OnRuntimeEvent' | 'OnRuntimeSessionChanged',
    data: unknown
): void => {
    if (type === 'OnRuntimeEvent') {
        host.pushEvent({ type: 'OnRuntimeEvent', success: true, data: data as OnRuntimeEventPayload });
        return;
    }
    host.pushEvent({ type: 'OnRuntimeSessionChanged', success: true, data: data as OnRuntimeSessionChangedPayload });
};
