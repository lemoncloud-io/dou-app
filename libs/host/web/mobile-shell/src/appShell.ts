import type { AppShellPort, ShellOrBrowser } from '@chatic/ports';

import type { ShellBridge } from './bridge';

export const PERMISSION_REQUEST_TIMEOUT_MS = 60_000;

export interface MobileShellAppShellOptions {
    readonly edgeSwipe: ShellOrBrowser;
}

export const mobileShellAppShell =
    (bridge: ShellBridge, { edgeSwipe }: MobileShellAppShellOptions = { edgeSwipe: 'shell' }) =>
    (base: Pick<AppShellPort, 'kind' | 'os'>): AppShellPort => ({
        ...base,
        ownsWindow: true,
        reportsKeyboardHeight: true,
        haptics: { play: kind => bridge.post({ type: 'TriggerHaptic', data: { kind } }) },
        preferences: {
            save: async (key, value) => {
                await bridge.request({ type: 'SavePreference', data: { key, value } });
            },
            read: async key => (await bridge.request({ type: 'FetchPreference', data: { key } })).data.value,
        },
        backGesture: {
            edgeSwipe,
            setCanGoBack: canGoBack =>
                bridge.post({ type: 'SetCanGoBack', data: { canGoBack, includesHistory: true } }),
        },
        iconBadge: {
            read: async () => {
                try {
                    if (base.os === 'ios') {
                        const response = await bridge.request({ type: 'FetchBadgeCount', data: {} });
                        if (!response?.success) return null;
                        return response.data?.count ?? null;
                    }
                    const response = await bridge.request({ type: 'FetchBadgeBase', data: {} });
                    if (!response?.success) return null;
                    return response.data?.base ?? null;
                } catch {
                    return null;
                }
            },
            set: count => bridge.post({ type: 'SetBadgeCount', data: { count } }),
            clearRoom: (cid, channelId) => bridge.post({ type: 'ClearRoomNotifications', data: { cid, channelId } }),
        },
        dockBadge: null,
        appIcon: {
            current: async () => {
                const response = await bridge.request({ type: 'FetchAppIcon', data: {} });
                if (!response.success || !response.data) return null;
                return { iconName: response.data.iconName, supported: response.data.supported };
            },
            options: async () => {
                const response = await bridge.request({ type: 'FetchAppIconList', data: {} });
                return response.success && response.data ? response.data.availableIcons : null;
            },
            change: async iconName => {
                const response = await bridge.request({ type: 'ChangeAppIcon', data: { iconName } });
                return response.success && response.data?.success ? { iconName: response.data.iconName } : null;
            },
        },
        storeUpdate: {
            check: async () => {
                const { data } = await bridge.request({ type: 'CheckAppUpdate', data: {} });
                return { updateAvailable: data.updateAvailable, latestVersion: data.latestVersion };
            },
            openStore: () => bridge.post({ type: 'OpenStore', data: {} }),
        },
        selfUpdate: null,
        systemSettings: {
            open: target => bridge.post({ type: 'OpenSettings', data: target ? { target } : {} }),
        },
        permissions: {
            asksOnce: base.os === 'ios',
            status: async permission => {
                try {
                    const response = await bridge.request({ type: 'GetPermissionStatus', data: { permission } });
                    return response.data?.status ?? null;
                } catch {
                    return null;
                }
            },
            request: async permission =>
                (
                    await bridge.request(
                        { type: 'RequestPermission', data: { permission } },
                        { timeoutMs: PERMISSION_REQUEST_TIMEOUT_MS }
                    )
                ).data?.status ?? null,
        },
    });
