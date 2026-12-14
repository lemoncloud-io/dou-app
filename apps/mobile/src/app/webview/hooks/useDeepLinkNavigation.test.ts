import { renderHook, act } from '@testing-library/react';

import { pushedEventErrors, pushedEvents } from './appEventContract';
import { useDeepLinkNavigation } from './useDeepLinkNavigation';
import { deeplinkService, logger, notificationService } from '../../services';
import { navigationRef } from '../../features/core/navigation/navigationRef';
import { navigationReplay } from '../utils/navigationReplay';
import { configurePerfTraces, resetPerfTraces } from '@chatic/perf';

let mockCapturedOnOpened: ((msg: any) => void) | undefined;
let mockCapturedSubscribe: ((url: string) => void) | undefined;
let mockGetInitialResult: any = null;
let mockGetInitialUrl: string | null = null;
let mockSubView: { viewId: string } | null = null;
const mockCloseSubWebView = jest.fn();
let mockAppStateListener: ((state: string) => void) | undefined;

jest.mock('react-native', () => ({
    AppState: {
        addEventListener: jest.fn((_event: string, listener: (state: string) => void) => {
            mockAppStateListener = listener;
            return { remove: jest.fn() };
        }),
    },
}));

jest.mock('react-native-config', () => ({ default: { VITE_ENV: 'DEV' } }));
jest.mock('../../features/core/navigation/navigationRef', () => ({
    navigationRef: { isReady: jest.fn(() => true), reset: jest.fn() },
}));

jest.mock('../../services', () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
    subWebViewService: {
        current: () => mockSubView,
        close: (...args: unknown[]) => mockCloseSubWebView(...args),
    },
    deeplinkService: {
        resolvePushTap: jest.fn(),
        resolveInbound: jest.fn(),
        getInitialUrl: jest.fn(() => Promise.resolve(mockGetInitialUrl)),
        subscribe: jest.fn((cb: (url: string) => void) => {
            mockCapturedSubscribe = cb;
            return jest.fn();
        }),
    },
    notificationService: {
        onNotificationOpenedApp: jest.fn((cb: (msg: any) => void) => {
            mockCapturedOnOpened = cb;
            return jest.fn();
        }),
        getInitialNotification: jest.fn(() => Promise.resolve(mockGetInitialResult)),
    },
}));

describe('useDeepLinkNavigation', () => {
    let bridge: { pushEvent: jest.Mock; pushEventAcrossReload: jest.Mock; isPageReloading: jest.Mock };

    beforeEach(() => {
        jest.clearAllMocks();
        mockCapturedOnOpened = undefined;
        mockCapturedSubscribe = undefined;
        mockGetInitialResult = null;
        mockGetInitialUrl = null;
        mockSubView = null;
        const push = jest.fn();
        bridge = {
            pushEvent: push,
            pushEventAcrossReload: jest.fn(event => push(event)),
            isPageReloading: jest.fn(() => false),
        };
    });

    describe('알림 탭 → OnNavigate', () => {
        it('백그라운드 알림 탭을 resolvePushTap 결과 경로로 OnNavigate 발행한다', () => {
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channel?channelId=room_123&cid=cloud_1');
            renderHook(() => useDeepLinkNavigation(bridge as any));

            const data = { link: 'channel?channelId=room_123', payload: { cid: 'cloud_1' } };
            act(() => {
                mockCapturedOnOpened?.({ data });
            });

            expect(deeplinkService.resolvePushTap).toHaveBeenCalledWith(data);
            expect(bridge.pushEvent).toHaveBeenCalledWith({
                type: 'OnNavigate',
                success: true,
                data: {
                    path: '/channel?channelId=room_123&cid=cloud_1',
                    replace: false,
                    perfTrace: expect.objectContaining({ entry: 'push_tap', coldStart: false }),
                },
            });
        });

        it('resolvePushTap이 null이면 OnNavigate를 발행하지 않는다 (앱만 포그라운드)', () => {
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue(null);
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedOnOpened?.({ data: { payload: { cid: 'cloud_1' } } });
            });

            expect(bridge.pushEvent).not.toHaveBeenCalled();
        });

        it('콜드 스타트(getInitialNotification) 탭도 OnNavigate로 발행한다', async () => {
            mockGetInitialResult = { data: { link: '/channels/1000001/room' } };
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/1000001/room?cid=cloud_1');

            renderHook(() => useDeepLinkNavigation(bridge as any));

            await act(async () => {
                await Promise.resolve();
            });

            expect(bridge.pushEvent).toHaveBeenCalledWith({
                type: 'OnNavigate',
                success: true,
                data: {
                    path: '/channels/1000001/room?cid=cloud_1',
                    replace: false,
                    perfTrace: expect.objectContaining({ entry: 'push_tap', coldStart: true }),
                },
            });
        });
    });

    describe('navigation replay after a WebView reload', () => {
        it('remembers the OnNavigate it sends, so a page that dies right after the tap can be given it again', () => {
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/room_9/room?cid=cloud_1');
            renderHook(() => useDeepLinkNavigation(bridge as unknown as Parameters<typeof useDeepLinkNavigation>[0]));
            navigationReplay.take();

            act(() => {
                mockCapturedOnOpened?.({ data: { link: 'channel?channelId=room_9' } });
            });

            const sent = bridge.pushEventAcrossReload.mock.calls[0][0];
            expect(sent.type).toBe('OnNavigate');
            expect(navigationReplay.take()).toBe(sent.data);
        });

        it('forgets the sent navigation once the app goes to the background', () => {
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/room_9/room?cid=cloud_1');
            renderHook(() => useDeepLinkNavigation(bridge as unknown as Parameters<typeof useDeepLinkNavigation>[0]));
            navigationReplay.take();

            act(() => {
                mockCapturedOnOpened?.({ data: { link: 'channel?channelId=room_9' } });
            });
            act(() => mockAppStateListener?.('background'));

            expect(navigationReplay.take()).toBeNull();
        });

        it('starts no room-open trace for a tap that lands while the page is reloading', () => {
            const backend = { start: jest.fn(), stop: jest.fn() };
            configurePerfTraces(backend);
            bridge.isPageReloading.mockReturnValue(true);
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/1/room');
            renderHook(() => useDeepLinkNavigation(bridge as unknown as Parameters<typeof useDeepLinkNavigation>[0]));

            act(() => {
                mockCapturedOnOpened?.({ data: { link: '/channels/1/room' } });
            });

            expect(backend.start).not.toHaveBeenCalled();
            expect(bridge.pushEventAcrossReload.mock.calls[0][0].data).not.toHaveProperty('perfTrace');
            resetPerfTraces();
        });
    });

    describe('room-open trace hand-over', () => {
        afterEach(() => resetPerfTraces());

        it('starts chat_room_open at the tap and hands its id and start time to the web', () => {
            const backend = { start: jest.fn(), stop: jest.fn() };
            configurePerfTraces(backend);
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/1/room');
            renderHook(() => useDeepLinkNavigation(bridge as any));

            const before = Date.now();
            act(() => {
                mockCapturedOnOpened?.({ data: { link: '/channels/1/room' } });
            });

            expect(backend.start).toHaveBeenCalledWith(expect.objectContaining({ name: 'chat_room_open' }));
            expect(backend.start).toHaveBeenCalledWith(expect.objectContaining({ name: 'chat_room_sync' }));
            const { perfTrace } = bridge.pushEvent.mock.calls[0][0].data;
            expect(perfTrace.id).toBe(backend.start.mock.calls[0][0].id);
            expect(perfTrace.syncId).toBe(backend.start.mock.calls[1][0].id);
            expect(perfTrace.startedAt).toBeGreaterThanOrEqual(before);
            expect(backend.stop).not.toHaveBeenCalled();
        });

        it('starts no trace for a navigation that does not open a room', () => {
            const backend = { start: jest.fn(), stop: jest.fn() };
            configurePerfTraces(backend);
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({
                kind: 'web',
                path: '/?provider=invite&code=x',
            });
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedSubscribe?.('chatic://invite');
            });

            expect(backend.start).not.toHaveBeenCalled();
            expect(bridge.pushEvent.mock.calls[0][0].data).not.toHaveProperty('perfTrace');
        });

        it('starts no trace for a tap that resolves to nowhere', () => {
            const backend = { start: jest.fn(), stop: jest.fn() };
            configurePerfTraces(backend);
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue(null);
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedOnOpened?.({ data: {} });
            });

            expect(backend.start).not.toHaveBeenCalled();
        });
    });

    describe('딥링크 → OnNavigate / navigationRef', () => {
        it('웜 딥링크(web)를 resolveInbound 후 OnNavigate로 발행한다', () => {
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/channels/1/room/' });
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedSubscribe?.('chatic://channels/1/room');
            });

            expect(deeplinkService.resolveInbound).toHaveBeenCalledWith('chatic://channels/1/room');
            expect(bridge.pushEvent).toHaveBeenCalledWith({
                type: 'OnNavigate',
                success: true,
                data: {
                    path: '/channels/1/room/',
                    replace: false,
                    perfTrace: expect.objectContaining({ entry: 'deeplink', coldStart: false }),
                },
            });
        });

        it('target=native 딥링크는 navigationRef.reset으로 적용하고 OnNavigate는 발행하지 않는다', () => {
            const state = { routes: [{ name: 'Debug', state: { routes: [{ name: 'DeeplinkTest' }] } }] };
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'native', state });
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedSubscribe?.('chatic://debug/DeeplinkTest?target=native');
            });

            expect(navigationRef.reset).toHaveBeenCalledWith(state);
            expect(bridge.pushEvent).not.toHaveBeenCalled();
        });

        it('closes a showing sub WebView as system before it navigates the web', () => {
            mockSubView = { viewId: 'view-1' };
            mockCloseSubWebView.mockImplementation(() => bridge.pushEvent({ type: 'OnSubWebViewClosed' }));
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/channels/1/room/' });
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedSubscribe?.('chatic://channels/1/room');
            });

            expect(mockCloseSubWebView).toHaveBeenCalledWith('view-1', 'system');
            expect(bridge.pushEvent.mock.calls.map(([event]) => event.type)).toEqual([
                'OnSubWebViewClosed',
                'OnNavigate',
            ]);
        });

        it('closes nothing when no sub WebView shows', () => {
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/channels/1/room/' });
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedSubscribe?.('chatic://channels/1/room');
            });

            expect(mockCloseSubWebView).not.toHaveBeenCalled();
        });

        it('invalid 딥링크는 deepLinkError를 세운다', () => {
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'invalid', error: 'bad scheme' });
            const { result } = renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedSubscribe?.('unsupported://xyz');
            });

            expect(result.current.deepLinkError).toBe(true);
            expect(result.current.deepLinkErrorReason).toBe('bad scheme');
            expect(bridge.pushEvent).not.toHaveBeenCalled();
        });
    });

    describe('app → web event contract', () => {
        const entries: Array<[string, boolean, () => void]> = [
            ['a warm notification tap', false, () => mockCapturedOnOpened?.({ data: {}, messageId: 'm1' })],
            ['a warm deep link', false, () => mockCapturedSubscribe?.('chatic://channels/1/room')],
            ['a cold-start notification tap', true, () => (mockGetInitialResult = { data: {}, messageId: 'm1' })],
            ['a cold-start deep link', true, () => (mockGetInitialUrl = 'chatic://channels/1/room')],
        ];

        it.each(entries)("pushes 'OnNavigate' with a room-open trace for %s", async (_entry, cold, trigger) => {
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/1/room?cid=cloud_1');
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/channels/1/room' });
            if (cold) trigger();

            renderHook(() => useDeepLinkNavigation(bridge as any));
            await act(async () => {
                if (!cold) trigger();
                await Promise.resolve();
            });

            expect(pushedEvents(bridge.pushEvent)).toEqual([
                expect.objectContaining({
                    type: 'OnNavigate',
                    data: expect.objectContaining({ perfTrace: expect.objectContaining({ coldStart: cold }) }),
                }),
            ]);
            expect(pushedEventErrors(pushedEvents(bridge.pushEvent))).toEqual([]);
        });

        it("pushes 'OnNavigate' without a trace for a path that is not a room", () => {
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/?provider=invite' });
            renderHook(() => useDeepLinkNavigation(bridge as any));

            act(() => {
                mockCapturedSubscribe?.('chatic://invite');
            });

            expect(pushedEvents(bridge.pushEvent)).toEqual([
                expect.objectContaining({ type: 'OnNavigate', data: { path: '/?provider=invite', replace: false } }),
            ]);
            expect(pushedEventErrors(pushedEvents(bridge.pushEvent))).toEqual([]);
        });
    });

    it('bridge가 없으면 캡처를 등록하지 않는다', () => {
        renderHook(() => useDeepLinkNavigation(undefined));

        expect(mockCapturedSubscribe).toBeUndefined();
        expect(mockCapturedOnOpened).toBeUndefined();
        expect(deeplinkService.getInitialUrl).not.toHaveBeenCalled();
    });

    describe('cold-start capture hardening', () => {
        it('drops a rejected deep link lookup without navigating', async () => {
            (deeplinkService.getInitialUrl as jest.Mock).mockRejectedValueOnce(new Error('no bridge'));

            renderHook(() => useDeepLinkNavigation(bridge as any));

            await act(async () => {
                await Promise.resolve();
            });

            expect(bridge.pushEvent).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledWith(
                'DEEPLINK',
                expect.stringContaining('Cold-start link lookup failed'),
                expect.anything()
            );
        });

        it('drops a rejected notification lookup without navigating', async () => {
            (notificationService.getInitialNotification as jest.Mock).mockRejectedValueOnce(new Error('no fcm'));

            renderHook(() => useDeepLinkNavigation(bridge as any));

            await act(async () => {
                await Promise.resolve();
            });

            expect(bridge.pushEvent).not.toHaveBeenCalled();
            expect(logger.warn).toHaveBeenCalledWith(
                'DEEPLINK',
                expect.stringContaining('Cold-start notification lookup failed'),
                expect.anything()
            );
        });

        it('emits only one navigation when a cold-start link and tap both arrive', async () => {
            mockGetInitialUrl = 'chatic://channels/1/room';
            mockGetInitialResult = { data: { link: '/channels/1/room' } };
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/channels/1/room' });
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/1/room?cid=cloud_1');

            renderHook(() => useDeepLinkNavigation(bridge as any));

            await act(async () => {
                await Promise.resolve();
            });

            expect(bridge.pushEvent).toHaveBeenCalledTimes(1);
        });

        it('skips both cold-start lookups when the app restarted itself', async () => {
            mockGetInitialUrl = 'chatic://channels/1/room';
            mockGetInitialResult = { data: { link: '/channels/1/room' } };
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/channels/1/room' });
            (deeplinkService.resolvePushTap as jest.Mock).mockReturnValue('/channels/1/room?cid=cloud_1');

            renderHook(() => useDeepLinkNavigation(bridge as any, { skipColdStart: true }));

            await act(async () => {
                await Promise.resolve();
            });

            expect(deeplinkService.getInitialUrl).not.toHaveBeenCalled();
            expect(notificationService.getInitialNotification).not.toHaveBeenCalled();
            expect(bridge.pushEvent).not.toHaveBeenCalled();
        });

        it('still follows a warm link after a restart that skipped the cold start', () => {
            (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'web', path: '/channels/2/room' });
            renderHook(() => useDeepLinkNavigation(bridge as any, { skipColdStart: true }));

            act(() => {
                mockCapturedSubscribe?.('chatic://channels/2/room');
            });

            expect(bridge.pushEvent).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'OnNavigate',
                    data: expect.objectContaining({ path: '/channels/2/room' }),
                })
            );
        });

        it('retries a cold-start native route until the navigator is ready', async () => {
            jest.useFakeTimers();
            try {
                const state = { routes: [{ name: 'Debug' }] };
                mockGetInitialUrl = 'chatic://debug/test?target=native';
                (deeplinkService.resolveInbound as jest.Mock).mockReturnValue({ kind: 'native', state });
                (navigationRef.isReady as jest.Mock).mockReturnValue(false);

                renderHook(() => useDeepLinkNavigation(bridge as any));

                await act(async () => {
                    await Promise.resolve();
                });
                expect(navigationRef.reset).not.toHaveBeenCalled();

                (navigationRef.isReady as jest.Mock).mockReturnValue(true);
                act(() => {
                    jest.advanceTimersByTime(1000);
                });
                expect(navigationRef.reset).toHaveBeenCalledWith(state);
            } finally {
                jest.useRealTimers();
                (navigationRef.isReady as jest.Mock).mockReturnValue(true);
            }
        });
    });
});
