import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { act, render, renderHook } from '@testing-library/react';

import { configurePerfTraces, resetPerfTraces } from '@chatic/perf';

import {
    MEASURED_SCREENS,
    SCREEN_RENDER_TIMEOUT_MS,
    screenRenderTrace,
    useScreenRenderTrace,
    type ScreenRenderRouter,
} from './screenRenderTrace';

import type { PerfTraceBackend } from '@chatic/perf';

const backend = { start: jest.fn(), stop: jest.fn() } satisfies PerfTraceBackend;

const routerAt = (initial: string) => {
    const listeners = new Set<(state: ScreenRenderRouter['state']) => void>();
    const router: ScreenRenderRouter = {
        state: { location: { pathname: initial } },
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    const go = (pathname: string) => {
        router.state = { location: { pathname } };
        listeners.forEach(listener => listener(router.state));
    };
    return { router, go };
};

const setVisibility = (state: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
};

let stop: () => void = () => undefined;
const observeFrom = (initial: string) => {
    const { router, go } = routerAt(initial);
    stop = screenRenderTrace.observe(router);
    return go;
};

beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: 1_000_000 });
    configurePerfTraces(backend);
});

afterEach(() => {
    stop();
    setVisibility('visible');
    resetPerfTraces();
    jest.useRealTimers();
});

describe('screenRenderTrace', () => {
    it.each([
        ['/', MEASURED_SCREENS.home, '/'],
        ['/place/p1/settings/channels', MEASURED_SCREENS.placeChannels, '/place/:id/settings/channels'],
        ['/mypage/settings', MEASURED_SCREENS.settings, '/mypage/settings'],
    ])('records %s once, by its route template', (path, screen, template) => {
        const go = observeFrom('/search');

        go(path);
        const { rerender } = renderHook(() => useScreenRenderTrace(screen));
        rerender();

        expect(backend.stop).toHaveBeenCalledTimes(1);
        expect(backend.stop.mock.calls[0][0]).toMatchObject({
            name: 'screen_render',
            attributes: { screen: template, cache: 'hit' },
            metrics: { mount: expect.any(Number) },
        });
    });

    it('runs from the route change to the content, past the skeleton, and says the cache missed', () => {
        const go = observeFrom('/search');

        go('/');
        jest.advanceTimersByTime(40);
        const { rerender } = renderHook(
            ({ hasContent }) => useScreenRenderTrace(MEASURED_SCREENS.home, { hasContent }),
            { initialProps: { hasContent: false } }
        );
        expect(backend.stop).not.toHaveBeenCalled();
        jest.advanceTimersByTime(300);
        rerender({ hasContent: true });

        expect(backend.stop.mock.calls[0][0]).toMatchObject({
            durationMs: 340,
            attributes: { cache: 'miss' },
            metrics: { mount: 40 },
        });
    });

    it('leaves the cache out for a screen that reads none', () => {
        const go = observeFrom('/');

        go('/mypage/settings');
        renderHook(() => useScreenRenderTrace(MEASURED_SCREENS.settings, { readsCache: false }));

        expect(backend.stop.mock.calls[0][0].attributes).toEqual({ screen: '/mypage/settings' });
    });

    it('does not measure the screen the app started on, nor a change of query or state on it', () => {
        const go = observeFrom('/');
        renderHook(() => useScreenRenderTrace(MEASURED_SCREENS.home));

        go('/');
        renderHook(() => useScreenRenderTrace(MEASURED_SCREENS.home));

        expect(backend.start).not.toHaveBeenCalled();
        expect(backend.stop).not.toHaveBeenCalled();
    });

    it('starts nothing for a screen that is not measured', () => {
        observeFrom('/')('/search');

        expect(backend.start).not.toHaveBeenCalled();
    });

    it.each([
        ['the user goes elsewhere', (go: (path: string) => void) => go('/search')],
        ['the page is hidden', () => setVisibility('hidden')],
        ['it takes too long', () => jest.advanceTimersByTime(SCREEN_RENDER_TIMEOUT_MS)],
    ])('records nothing when %s before the content is up', (_, interrupt) => {
        const go = observeFrom('/search');
        go('/');
        const { rerender } = renderHook(
            ({ hasContent }) => useScreenRenderTrace(MEASURED_SCREENS.home, { hasContent }),
            { initialProps: { hasContent: false } }
        );

        interrupt(go);
        rerender({ hasContent: true });

        expect(backend.stop).not.toHaveBeenCalled();
    });
});

describe('screenRenderTrace — behind the real router', () => {
    it('has its trace open by the time the page commits, once per visit, also in strict mode', async () => {
        const jsdomRequest = globalThis.Request;
        globalThis.Request = class {
            signal = new AbortController().signal;
        } as unknown as typeof Request;
        const Home = () => {
            useScreenRenderTrace(MEASURED_SCREENS.home);
            return null;
        };
        const router = createMemoryRouter(
            [
                { path: '/', element: <Home /> },
                { path: '/search', element: null },
            ],
            { initialEntries: ['/'] }
        );
        stop = screenRenderTrace.observe(router);
        render(
            <StrictMode>
                <RouterProvider router={router} />
            </StrictMode>
        );
        expect(backend.stop).not.toHaveBeenCalled();

        await act(async () => router.navigate('/search'));
        await act(async () => router.navigate('/'));
        expect(backend.stop).toHaveBeenCalledTimes(1);

        await act(async () => router.navigate('/search'));
        await act(async () => router.navigate('/'));
        expect(backend.stop).toHaveBeenCalledTimes(2);
        globalThis.Request = jsdomRequest;
    });
});
