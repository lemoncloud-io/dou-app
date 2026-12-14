import type { IAppBridgeHost } from '@chatic/bridge-host';
import type { AppMessageData } from '@chatic/bridge-messages';

export type NavigationPayload = AppMessageData<'OnNavigate'>['data'];

export const NAVIGATION_REPLAY_WINDOW_MS = 10_000;

export interface NavigationReplay {
    remember(payload: NavigationPayload, at?: number): void;
    take(now?: number): NavigationPayload | null;
    forget(): void;
}

export const createNavigationReplay = (windowMs = NAVIGATION_REPLAY_WINDOW_MS): NavigationReplay => {
    let recent: { payload: NavigationPayload; at: number } | null = null;

    return {
        remember: (payload, at = Date.now()) => {
            recent = { payload, at };
        },
        take: (now = Date.now()) => {
            const held = recent;
            recent = null;
            if (!held || now - held.at > windowMs) return null;
            return held.payload;
        },
        forget: () => {
            recent = null;
        },
    };
};

export const navigationReplay = createNavigationReplay();

export const prepareBridgeForReload = (
    bridge: Pick<IAppBridgeHost, 'beginPageReload' | 'pushEventToNextPage'>,
    replay: NavigationReplay = navigationReplay,
    now = Date.now()
): NavigationPayload | null => {
    const pageWasLive = bridge.beginPageReload();
    const lost = replay.take(now);
    if (!pageWasLive) return null;
    if (!lost) return null;
    const { perfTrace: _staleTrace, ...data } = lost;
    bridge.pushEventToNextPage<'OnNavigate'>({ type: 'OnNavigate', success: true, data });
    return data;
};
