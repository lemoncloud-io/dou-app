import type { IAppBridgeHost } from '@chatic/bridge-host';
import type { WebMessageData } from '@chatic/bridge-messages';
import { renderHook, act } from '@testing-library/react';

import { pushedEventErrors, pushedEvents } from './appEventContract';
import { useFcmHandler } from './useFcmHandler';
import { notificationService, pushEventManager } from '../../services';
import { acquirePushToken } from '@chatic/push-mobile';

let mockOnMessageCb: ((msg: any) => void) | undefined;
let mockOnReceiveCb: ((msg: any) => void) | undefined;

let mockForegroundPushCb: ((event: any) => void) | undefined;

jest.mock('react-native', () => ({
    DeviceEventEmitter: {
        addListener: jest.fn((event: string, cb: (payload: any) => void) => {
            if (event === 'onForegroundPushReceived') mockForegroundPushCb = cb;
            return { remove: jest.fn() };
        }),
    },
    Platform: { OS: 'ios' },
}));

jest.mock('../../services', () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
    notificationService: {
        onMessage: jest.fn((cb: (msg: any) => void) => {
            mockOnMessageCb = cb;
            return jest.fn();
        }),
        onNotificationOpenedApp: jest.fn(() => jest.fn()),
        getInitialNotification: jest.fn(() => Promise.resolve(null)),
        deleteToken: jest.fn(() => Promise.resolve()),
    },
    pushEventManager: {
        onReceiveNotification: jest.fn((cb: (msg: any) => void) => {
            mockOnReceiveCb = cb;
            return jest.fn();
        }),
        emitReceiveNotification: jest.fn(),
    },
}));

jest.mock('@chatic/push-mobile', () => ({ acquirePushToken: jest.fn() }));

const mockDrain = jest.fn();
const mockClearRoom = jest.fn();
jest.mock('../../bridge', () => ({
    PushMarksBridge: { drain: () => mockDrain() },
    BadgeSyncBridge: { clearRoom: (cid: string, channelId: string) => mockClearRoom(cid, channelId) },
}));

describe('useFcmHandler - 포그라운드 푸시 → OnReceiveNotification', () => {
    let bridge: { pushEvent: jest.Mock };

    beforeEach(() => {
        jest.clearAllMocks();
        mockOnMessageCb = undefined;
        mockOnReceiveCb = undefined;
        mockForegroundPushCb = undefined;
        bridge = { pushEvent: jest.fn() };
    });

    describe('handleClearRoomNotifications', () => {
        const message: WebMessageData<'ClearRoomNotifications'> = {
            type: 'ClearRoomNotifications',
            data: { cid: 'cloud-a', channelId: 'room-1' },
        };

        it('clears the named room and answers success', async () => {
            mockClearRoom.mockResolvedValue(undefined);
            const { result } = renderHook(() => useFcmHandler(bridge as unknown as IAppBridgeHost));

            const response = await result.current.handleClearRoomNotifications(message);

            expect(mockClearRoom).toHaveBeenCalledWith('cloud-a', 'room-1');
            expect(response).toEqual({ type: 'OnClearRoomNotifications', success: true, data: { success: true } });
        });

        it('answers a failure when the native side refuses', async () => {
            mockClearRoom.mockRejectedValue(new Error('no module'));
            const { result } = renderHook(() => useFcmHandler(bridge as unknown as IAppBridgeHost));

            await expect(result.current.handleClearRoomNotifications(message)).resolves.toMatchObject({
                type: 'OnClearRoomNotifications',
                success: false,
                error: { code: 'BADGE_ERROR' },
            });
        });
    });

    describe('handleFetchPushMarks', () => {
        it('네이티브 drain 결과를 OnFetchPushMarks 성공 응답으로 감싼다', async () => {
            mockDrain.mockResolvedValue([{ cid: 'cloud_1' }]);
            const { result } = renderHook(() => useFcmHandler(bridge as any));

            const response = await result.current.handleFetchPushMarks({} as any);

            expect(response).toEqual({
                type: 'OnFetchPushMarks',
                success: true,
                data: { marks: [{ cid: 'cloud_1' }] },
            });
        });

        it('drain이 실패하면 실패 응답을 반환한다', async () => {
            mockDrain.mockRejectedValue(new Error('native error'));
            const { result } = renderHook(() => useFcmHandler(bridge as any));

            const response = await result.current.handleFetchPushMarks({} as any);

            expect(response).toEqual({
                type: 'OnFetchPushMarks',
                success: false,
                error: { code: 'PUSH_MARKS_ERROR', message: 'native error' },
            });
        });
    });

    it('포그라운드 수신(onMessage)을 PushEventManager로 전달한다', () => {
        renderHook(() => useFcmHandler(bridge as any));
        const message = { notification: { title: 't', body: 'b' }, data: { id: '1' } };

        act(() => {
            mockOnMessageCb?.(message);
        });

        expect(pushEventManager.emitReceiveNotification).toHaveBeenCalledWith(message);
    });

    it('PushEventManager 수신 이벤트를 OnReceiveNotification 브릿지 이벤트로 발행한다', () => {
        renderHook(() => useFcmHandler(bridge as any));
        const message = { notification: { title: '제목', body: '본문' }, data: { id: '1' } };

        act(() => {
            mockOnReceiveCb?.(message);
        });

        expect(bridge.pushEvent).toHaveBeenCalledWith({
            type: 'OnReceiveNotification',
            success: true,
            data: { notification: { title: '제목', body: '본문', data: { id: '1' } } },
        });
    });

    describe('안드로이드 네이티브 포그라운드 이벤트 매핑', () => {
        const emitNative = () =>
            act(() => {
                mockForegroundPushCb?.({
                    messageId: 'm1',
                    type: 'chat',
                    title: '제목',
                    body: '본문',
                    clickAction: 'chatic://channels/ch1/room',
                    channelId: 'dou_chat',
                    timestamp: '1700000000000',
                    payload: JSON.stringify({ channelId: 'ch1', ownerId: 'u1', cid: 'c1' }),
                    data: { silent: 'false', channel_id: 'dou_chat', extra: 'kept' },
                });
            });

        it('FCM 데이터 전체와 payload 안의 필드를 모두 웹으로 넘긴다', () => {
            renderHook(() => useFcmHandler(bridge as any));

            emitNative();

            const [message] = (pushEventManager.emitReceiveNotification as jest.Mock).mock.calls[0];
            expect(message.data).toMatchObject({
                channelId: 'ch1',
                ownerId: 'u1',
                cid: 'c1',
                extra: 'kept',
                payload: JSON.stringify({ channelId: 'ch1', ownerId: 'u1', cid: 'c1' }),
            });
        });

        it('OS 알림 채널을 chat channelId 자리에 덮어쓰지 않는다', () => {
            renderHook(() => useFcmHandler(bridge as any));

            emitNative();

            const [message] = (pushEventManager.emitReceiveNotification as jest.Mock).mock.calls[0];
            expect(message.data.channelId).toBe('ch1');
            expect(message.data.notificationChannelId).toBe('dou_chat');
        });
    });

    describe('app → web event contract', () => {
        it("pushes 'OnReceiveNotification' for a foreground push the notification library delivers", () => {
            renderHook(() => useFcmHandler(bridge as any));

            act(() => {
                mockOnReceiveCb?.({
                    messageId: 'm1',
                    sentTime: 1_700_000_000_000,
                    notification: { title: 'title', body: 'body' },
                    data: { channelId: 'ch1', cid: 'c1' },
                });
            });

            expect(pushedEvents(bridge.pushEvent)).toEqual([
                expect.objectContaining({ type: 'OnReceiveNotification' }),
            ]);
            expect(pushedEventErrors(pushedEvents(bridge.pushEvent))).toEqual([]);
        });

        it("pushes 'OnReceiveNotification' for a push Android's native service relays", () => {
            renderHook(() => useFcmHandler(bridge as any));
            act(() => {
                mockForegroundPushCb?.({
                    messageId: 'm1',
                    type: 'chat',
                    title: 'title',
                    body: 'body',
                    clickAction: 'chatic://channels/ch1/room',
                    channelId: 'dou_chat',
                    timestamp: '1700000000000',
                    payload: JSON.stringify({ channelId: 'ch1', cid: 'c1' }),
                    data: { silent: 'false' },
                });
            });
            const [relayed] = (pushEventManager.emitReceiveNotification as jest.Mock).mock.calls[0];

            act(() => {
                mockOnReceiveCb?.(relayed);
            });

            expect(pushedEvents(bridge.pushEvent)).toEqual([
                expect.objectContaining({ type: 'OnReceiveNotification' }),
            ]);
            expect(pushedEventErrors(pushedEvents(bridge.pushEvent))).toEqual([]);
        });
    });

    it('알림 탭 라우팅은 더 이상 구독하지 않는다 (useDeepLinkNavigation로 이관)', () => {
        renderHook(() => useFcmHandler(bridge as any));

        expect(notificationService.onNotificationOpenedApp).not.toHaveBeenCalled();
        expect(notificationService.getInitialNotification).not.toHaveBeenCalled();
    });
});

describe('useFcmHandler — DeleteFcmToken (ADR-0080 결정 11)', () => {
    beforeEach(() => jest.clearAllMocks());

    it('토큰을 지우고 성공을 알린다', async () => {
        const bridge = { pushEvent: jest.fn() };
        const { result } = renderHook(() => useFcmHandler(bridge as never));

        const response = await result.current.handleDeleteFcmToken({ type: 'DeleteFcmToken', data: {} } as never);

        expect(notificationService.deleteToken).toHaveBeenCalledTimes(1);
        expect(response).toEqual({ type: 'OnDeleteFcmToken', success: true, data: { success: true } });
    });

    it('토큰이 원래 없었어도 성공으로 답한다', async () => {
        (notificationService.deleteToken as jest.Mock).mockResolvedValue(undefined);
        const bridge = { pushEvent: jest.fn() };
        const { result } = renderHook(() => useFcmHandler(bridge as never));

        const response = await result.current.handleDeleteFcmToken({ type: 'DeleteFcmToken', data: {} } as never);

        expect(response).toMatchObject({ success: true });
    });
});

describe('useFcmHandler push token', () => {
    it.each([
        [{}, true],
        [{ prompt: true }, true],
        [{ prompt: false }, false],
        [undefined, true],
    ])('for %j raises the OS prompt: %s', async (data, prompt) => {
        (acquirePushToken as jest.Mock).mockResolvedValue('tok');
        const { result } = renderHook(() => useFcmHandler({ pushEvent: jest.fn() } as never));

        await result.current.fetchFcmToken({ type: 'FetchFcmToken', data } as never);

        expect(acquirePushToken).toHaveBeenLastCalledWith(notificationService, 'ios', { prompt });
    });
});
