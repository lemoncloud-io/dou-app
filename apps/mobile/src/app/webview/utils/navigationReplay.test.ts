import {
    createNavigationReplay,
    NAVIGATION_REPLAY_WINDOW_MS,
    prepareBridgeForReload,
    type NavigationPayload,
} from './navigationReplay';

const navigate = (path: string): NavigationPayload => ({ path, replace: false });

describe('createNavigationReplay', () => {
    it('hands back the navigation sent within the window, once', () => {
        const replay = createNavigationReplay();
        replay.remember(navigate('/channels/c1/room'), 1_000);

        expect(replay.take(1_000 + NAVIGATION_REPLAY_WINDOW_MS)?.path).toBe('/channels/c1/room');
        expect(replay.take(1_000 + NAVIGATION_REPLAY_WINDOW_MS)).toBeNull();
    });

    it('drops a navigation older than the window', () => {
        const replay = createNavigationReplay();
        replay.remember(navigate('/channels/c1/room'), 1_000);

        expect(replay.take(1_001 + NAVIGATION_REPLAY_WINDOW_MS)).toBeNull();
    });

    it('keeps only the latest navigation', () => {
        const replay = createNavigationReplay();
        replay.remember(navigate('/channels/c1/room'), 1_000);
        replay.remember(navigate('/channels/c2/room'), 2_000);

        expect(replay.take(2_500)?.path).toBe('/channels/c2/room');
    });

    it('forgets a navigation once the app has left the foreground', () => {
        const replay = createNavigationReplay();
        replay.remember({ path: '/channels/c1/room', replace: false }, 1_000);
        replay.forget();
        expect(replay.take(1_010)).toBeNull();
    });

    it('has nothing to hand back before anything was sent', () => {
        expect(createNavigationReplay().take(0)).toBeNull();
    });
});

describe('prepareBridgeForReload', () => {
    it('holds the lost navigation for the next page, without the stale perf trace', () => {
        const bridge = { beginPageReload: jest.fn(() => true), pushEventToNextPage: jest.fn() };
        const replay = createNavigationReplay();
        replay.remember(
            {
                path: '/channels/c1/room?cid=1&sid=2',
                replace: false,
                perfTrace: { id: 't', syncId: 's', startedAt: 5_000, entry: 'push_tap', coldStart: false },
            },
            5_000
        );

        const sent = { path: '/channels/c1/room?cid=1&sid=2', replace: false };
        expect(prepareBridgeForReload(bridge, replay, 5_030)).toEqual(sent);
        expect(bridge.pushEventToNextPage).toHaveBeenCalledWith({ type: 'OnNavigate', success: true, data: sent });
    });

    it('holds nothing when no recent navigation was lost', () => {
        const bridge = { beginPageReload: jest.fn(() => true), pushEventToNextPage: jest.fn() };
        const replay = createNavigationReplay();
        replay.remember(navigate('/channels/c1/room'), 0);

        expect(prepareBridgeForReload(bridge, replay, NAVIGATION_REPLAY_WINDOW_MS + 1)).toBeNull();
        expect(bridge.pushEventToNextPage).not.toHaveBeenCalled();
        expect(bridge.beginPageReload).toHaveBeenCalledTimes(1);
    });

    it('holds nothing when the dying page never became ready, since the boot buffer still has the tap', () => {
        const bridge = { beginPageReload: jest.fn(() => false), pushEventToNextPage: jest.fn() };
        const replay = createNavigationReplay();
        replay.remember({ path: '/channels/c1/room', replace: false }, 1_000);

        expect(prepareBridgeForReload(bridge, replay, 1_010)).toBeNull();
        expect(bridge.pushEventToNextPage).not.toHaveBeenCalled();
        expect(replay.take(1_020)).toBeNull();
    });
});
