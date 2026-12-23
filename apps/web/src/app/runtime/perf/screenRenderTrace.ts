import { useEffect } from 'react';

import { isPageHidden, startPerfTrace } from '@chatic/perf';

import { ROUTES } from '../../routes/paths';
import { routeTemplateOf } from '../telemetry/routeTemplate';

import type { PerfTrace } from '@chatic/perf';

export const SCREEN_RENDER_TIMEOUT_MS = 30_000;

export const MEASURED_SCREENS = {
    home: ROUTES.root,
    placeChannels: ROUTES.place.settingsChannels(':id'),
    settings: ROUTES.mypage.settings.root,
} as const;

export type MeasuredScreen = (typeof MEASURED_SCREENS)[keyof typeof MEASURED_SCREENS];

export interface ScreenRenderRouter {
    state: { location: { pathname: string } };
    subscribe(listener: (state: { location: { pathname: string } }) => void): () => void;
}

const isMeasured = (template: string | undefined): template is MeasuredScreen =>
    (Object.values(MEASURED_SCREENS) as (string | undefined)[]).includes(template);

class ScreenRenderTraceSlot {
    private current: { screen: MeasuredScreen; trace: PerfTrace; timer: ReturnType<typeof setTimeout> } | null = null;

    private pathname: string | undefined;

    public observe(router: ScreenRenderRouter): () => void {
        this.drop();
        this.pathname = router.state.location.pathname;
        const unsubscribe = router.subscribe(state => this.enter(state.location.pathname));
        return () => {
            unsubscribe();
            this.drop();
        };
    }

    public committed(screen: MeasuredScreen, hasContent: boolean, readsCache: boolean): void {
        const trace = this.current?.screen === screen ? this.current.trace : undefined;
        if (!trace) return;
        if (!trace.hasMetric('mount')) {
            trace.mark('mount');
            if (readsCache) trace.putAttribute('cache', hasContent ? 'hit' : 'miss');
        }
        if (!hasContent) return;
        this.drop();
        trace.stop();
    }

    public drop(): void {
        if (this.current) clearTimeout(this.current.timer);
        this.current = null;
    }

    private enter(pathname: string): void {
        if (pathname === this.pathname) return;
        this.pathname = pathname;
        this.drop();
        const screen = routeTemplateOf(pathname);
        if (!isMeasured(screen) || isPageHidden()) return;
        const trace = startPerfTrace('screen_render');
        trace.putAttribute('screen', screen);
        this.current = { screen, trace, timer: setTimeout(() => this.drop(), SCREEN_RENDER_TIMEOUT_MS) };
    }
}

export const screenRenderTrace = new ScreenRenderTraceSlot();

if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') screenRenderTrace.drop();
    });
}

export const useScreenRenderTrace = (
    screen: MeasuredScreen,
    { hasContent = true, readsCache = true }: { hasContent?: boolean; readsCache?: boolean } = {}
): void => {
    // ratchet-allow useEffect -- a committed render is what the trace measures, and only an effect runs after it
    useEffect(() => screenRenderTrace.committed(screen, hasContent, readsCache), [screen, hasContent, readsCache]);
};
