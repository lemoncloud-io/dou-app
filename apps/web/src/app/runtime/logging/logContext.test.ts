let mockInsideTheApp = false;
jest.mock('../../../config/diagnosticsKind', () => ({
    diagnosticsKind: () => (mockInsideTheApp ? 'shell' : 'browser'),
}));

jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        session: {
            getGlobalSessionContext: jest.fn(),
        },
    })
);

import { resetHostProfileForTests } from '@chatic/bridge-client';
import { runtime } from '@chatic/runtime-react';
import { logger, setLogContextProvider } from '@chatic/logger';

import { attachLogContext, readLogContext, reportRunIdJoin, resetWebRunId } from './logContext';
import { setLaunchSessionOwner } from '../launchSessionOwner';
import { recordRoute, resetRouteTrail } from '../../utils/routeTrail';

const mockSession = runtime.session.getGlobalSessionContext as jest.Mock;

const sessionState = (over: Record<string, unknown> = {}) => ({
    identity: { userId: 'u-1' },
    cloud: { cloudId: 'c-1', siteId: 's-1' },
    ...over,
});

beforeEach(() => {
    jest.clearAllMocks();
    resetWebRunId();
    setLaunchSessionOwner(undefined);
    resetRouteTrail();
    mockSession.mockReturnValue(sessionState());
    delete (window as unknown as Record<string, unknown>).CHATIC_APP_RUN_ID;
    delete (window as unknown as Record<string, unknown>).CHATIC_APP_CURRENT_VERSION;
    delete (window as unknown as Record<string, unknown>).CHATIC_APP_PLATFORM;
    delete (window as unknown as Record<string, unknown>).CHATIC_APP_APPLICATION;
    delete (window as unknown as Record<string, unknown>).CHATIC_APP_DEVICE_MODEL;
    mockInsideTheApp = false;
});

describe('readLogContext', () => {
    it('세션에서 uid·cid·sid를 읽는다', () => {
        expect(readLogContext()).toEqual(expect.objectContaining({ uid: 'u-1', cid: 'c-1', sid: 's-1' }));
    });

    it('현재 라우트를 싣는다 — 전용 NAV 엔트리 대신 모든 엔트리가 화면을 들고 다닌다', () => {
        recordRoute('/home');
        recordRoute('/chat/42');

        expect(readLogContext().route).toBe('/chat/42');
    });

    it('네이티브가 주입한 runId·기기 정보를 그대로 쓴다', () => {
        Object.assign(window, {
            CHATIC_APP_RUN_ID: 'native-run-1',
            CHATIC_APP_CURRENT_VERSION: '0.22.0',
            CHATIC_APP_PLATFORM: 'ios',
            CHATIC_APP_DEVICE_MODEL: 'iPhone17,1',
        });

        expect(readLogContext()).toEqual(
            expect.objectContaining({
                runId: 'native-run-1',
                appVersion: '0.22.0',
                os: 'ios',
                model: 'iPhone17,1',
            })
        );
    });

    it('주입이 없으면 웹이 runId를 발급한다 — 웹이 앱보다 먼저 배포된다', () => {
        const runId = readLogContext().runId;

        expect(runId).toEqual(expect.any(String));
        expect(runId).not.toBe('');
    });

    it('웹이 발급한 runId는 세션 내내 같다 — 한 실행을 묶는 축이다', () => {
        expect(readLogContext().runId).toBe(readLogContext().runId);
    });

    it('세션 스토어가 준비되기 전에도 던지지 않는다 (부팅·게스트)', () => {
        mockSession.mockImplementation(() => {
            throw new Error('session not ready');
        });

        expect(() => readLogContext()).not.toThrow();
        expect(readLogContext().uid).toBeUndefined();
    });

    it('세션이 바뀌면 다음 호출부터 새 값을 준다 — 캐시하면 큐가 오염된다', () => {
        expect(readLogContext().uid).toBe('u-1');

        mockSession.mockReturnValue(sessionState({ identity: { userId: 'u-2' } }));

        expect(readLogContext().uid).toBe('u-2');
    });
});

describe('attachLogContext', () => {
    afterEach(() => setLogContextProvider(undefined));

    it('코어에 프로바이더를 등록하고 teardown으로 뗀다', () => {
        const detach = attachLogContext();
        expect(typeof detach).toBe('function');

        detach();
    });
});

describe('reportRunIdJoin — 조인이 깨진 실행을 말한다', () => {
    const warn = jest.spyOn(logger, 'warn').mockImplementation();

    const insideTheApp = () => {
        mockInsideTheApp = true;
    };

    beforeEach(() => warn.mockClear());
    afterAll(() => warn.mockRestore());

    it('앱 안에서 주입이 없으면 warn 한 건을 남긴다', () => {
        insideTheApp();

        reportRunIdJoin();

        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toBe('APP');
        expect(warn.mock.calls[0][1]).toContain('cannot be joined');
    });

    it('주입이 있으면 아무것도 남기지 않는다', () => {
        insideTheApp();
        (window as unknown as Record<string, unknown>).CHATIC_APP_RUN_ID = 'native-run-1';

        reportRunIdJoin();

        expect(warn).not.toHaveBeenCalled();
    });

    it('앱 밖에서는 주입이 없어도 남기지 않는다', () => {
        reportRunIdJoin();

        expect(warn).not.toHaveBeenCalled();
    });
});

describe('readLogContext — statistics context', () => {
    it('adds the route template next to the actual path, and nothing for a path no route defines', () => {
        recordRoute('/channels/U:1002053/room');
        expect(readLogContext()).toMatchObject({
            route: '/channels/U:1002053/room',
            routeTemplate: '/channels/:id/room',
        });

        recordRoute('/nowhere/at/all');
        expect(readLogContext().routeTemplate).toBeUndefined();
    });

    it('marks a standalone tab as the web platform in a browser host', () => {
        expect(readLogContext()).toMatchObject({ platform: 'web', host: 'browser' });
    });

    it('takes the injected platform inside the app', () => {
        mockInsideTheApp = true;
        (window as unknown as Record<string, unknown>).CHATIC_APP_PLATFORM = 'ios';

        expect(readLogContext()).toMatchObject({ platform: 'ios', host: 'app' });
    });
});

describe('readLogContext — which app the entry came from', () => {
    const inShell = (platform?: string, application?: string) => {
        mockInsideTheApp = true;
        window.CHATIC_APP_PLATFORM = platform;
        window.CHATIC_APP_APPLICATION = application;
    };

    it.each([
        ['the iOS app', 'ios', 'DoU', 'mobile', 'ios'],
        ['the Android app', 'android', 'DoU', 'mobile', 'android'],
        ['a phone app that names no application', 'ios', undefined, 'mobile', 'ios'],
        ['DoU Studio', 'desktop', 'chatic-desktop-tauri', 'studio', 'desktop'],
        ['the Electron app', 'desktop', 'chatic-desktop', 'desktop', 'desktop'],
        ['a desktop shell this build does not know', 'desktop', 'chatic-next', 'unknown-shell', 'desktop'],
        ['a desktop shell that names no application', 'desktop', undefined, 'unknown-shell', 'desktop'],
        ['a shell that says nothing about itself', undefined, undefined, 'unknown-shell', 'web'],
    ])('%s', (_shell, platform, application, app, logPlatform) => {
        inShell(platform, application);

        expect(readLogContext()).toMatchObject({ app, platform: logPlatform, host: 'app' });
    });

    it('is web in a browser tab', () => {
        expect(readLogContext()).toMatchObject({ app: 'web', platform: 'web', host: 'browser' });
    });

    describe('when the page keeps the logs although a shell is there', () => {
        beforeEach(() => {
            window.ChaticMessageHandler = { postMessage: () => undefined };
            resetHostProfileForTests();
        });

        afterEach(() => {
            delete window.ChaticMessageHandler;
            resetHostProfileForTests();
        });

        it.each([
            ['desktop', 'chatic-desktop-tauri', 'studio', 'desktop'],
            ['desktop', 'chatic-next', 'unknown-shell', 'desktop'],
            ['ios', 'DoU', 'mobile', 'web'],
        ])('%s · %s still names the shell', (platform, application, app, logPlatform) => {
            inShell(platform, application);
            mockInsideTheApp = false;

            expect(readLogContext()).toMatchObject({ app, platform: logPlatform, host: 'browser' });
        });
    });

    it('leaves os as the shell injected it', () => {
        inShell('desktop', 'chatic-desktop-tauri');

        expect(readLogContext().os).toBe('desktop');
    });
});

describe('the session owner', () => {
    it('stamps who holds the session inside the app, once the entry point has settled it', () => {
        mockInsideTheApp = true;
        expect(readLogContext().sessionOwner).toBeUndefined();

        setLaunchSessionOwner('native');

        expect(readLogContext().sessionOwner).toBe('native');
    });

    it('leaves it out in a browser tab, where only the page can hold it', () => {
        setLaunchSessionOwner('web');

        expect(readLogContext().sessionOwner).toBeUndefined();
    });
});
