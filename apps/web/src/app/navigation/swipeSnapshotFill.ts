import type { AppShellPort } from '@chatic/ports';

import { isRewindInFlight } from './stackDepth';

export const SWIPE_SNAPSHOT_FILL_ID = 'swipe-snapshot-fill';
export const SWIPE_SNAPSHOT_FILL_HOLD_MS = 1000;

const SHORT_OF = 0.75;
const MAX_FILL = 20_000;
const REMEMBERED_ENTRIES = 100;
const PAGE_TRANSITION_ATTRIBUTE = 'data-page-transition';
const FILL_STYLE =
    'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict';

export const fillNeeded = (left: number | undefined, now: number): number => {
    if (left === undefined || now >= left * SHORT_OF) return 0;
    return Math.min(left - now, MAX_FILL);
};

export const fillsSwipeSnapshots = (shell: Pick<AppShellPort, 'os' | 'backGesture'>): boolean =>
    shell.os === 'ios' && shell.backGesture?.edgeSwipe === 'shell';

const countElements = (doc: Document): number => doc.body?.getElementsByTagName('*').length ?? 0;

const indexOf = (win: Window): number | null => {
    const state = win.history.state as { idx?: unknown } | null;
    return typeof state?.idx === 'number' ? state.idx : null;
};

const pageStartedTheBack = (doc: Document): boolean =>
    doc.documentElement.hasAttribute(PAGE_TRANSITION_ATTRIBUTE) || isRewindInFlight();

export const installSwipeSnapshotFill = (win: Window = window): (() => void) => {
    const doc = win.document;
    const history = win.history;
    const counts = new Map<number, number>();
    const originalPush = history.pushState;
    let current = indexOf(win);
    let removeTimer: ReturnType<typeof setTimeout> | undefined;
    let frame: number | undefined;

    const clearFill = () => {
        clearTimeout(removeTimer);
        doc.getElementById(SWIPE_SNAPSHOT_FILL_ID)?.remove();
    };

    const remember = (index: number | null) => {
        if (index === null) return;
        counts.delete(index);
        counts.set(index, countElements(doc));
        if (counts.size > REMEMBERED_ENTRIES) counts.delete(counts.keys().next().value as number);
    };

    const fill = (index: number) => {
        const missing = fillNeeded(counts.get(index), countElements(doc));
        if (missing === 0) return;
        const box = doc.createElement('div');
        box.id = SWIPE_SNAPSHOT_FILL_ID;
        box.setAttribute('aria-hidden', 'true');
        box.style.cssText = FILL_STYLE;
        box.innerHTML = '<i>.</i>'.repeat(missing);
        doc.body.appendChild(box);
        removeTimer = setTimeout(clearFill, SWIPE_SNAPSHOT_FILL_HOLD_MS);
    };

    const wrapper = function pushState(this: History, ...args: Parameters<History['pushState']>) {
        clearFill();
        remember(indexOf(win));
        const result = originalPush.apply(this, args);
        current = indexOf(win);
        return result;
    };
    history.pushState = wrapper;

    const onPopState = () => {
        clearFill();
        remember(current);
        current = indexOf(win);
        if (frame !== undefined) win.cancelAnimationFrame(frame);
        frame = undefined;
        const landed = current;
        if (landed === null || pageStartedTheBack(doc)) return;
        frame = win.requestAnimationFrame(() => {
            frame = win.requestAnimationFrame(() => {
                frame = undefined;
                fill(landed);
            });
        });
    };

    win.addEventListener('popstate', onPopState);

    return () => {
        win.removeEventListener('popstate', onPopState);
        if (frame !== undefined) win.cancelAnimationFrame(frame);
        if (history.pushState === wrapper) history.pushState = originalPush;
        clearFill();
    };
};
