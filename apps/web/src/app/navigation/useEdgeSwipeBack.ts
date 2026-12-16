import { useEffect, useRef } from 'react';
import { isViewTransitionSupported } from '@lemoncloud/page-transition-core';

import { runtime } from '@chatic/runtime-react';

import {
    EDGE_SWIPE_SETTLE_MS,
    dragOffset,
    readIntent,
    remainingDuration,
    shouldCommit,
    startsAtEdge,
    velocityOf,
    type EdgeSwipeIntent,
    type VelocitySample,
} from './edgeSwipe';
import { canGoBackInApp, noteRewindStarted } from './stackDepth';
import { useNavigateWithTransition } from './usePageTransition';
import type { NavigateWithTransitionFn } from '@lemoncloud/react-page-transition';

export const EDGE_SWIPE_ATTRIBUTE = 'data-edge-swipe';
export const EDGE_SWIPE_LEAVING_ATTRIBUTE = 'data-edge-swipe-leaving';
export const EDGE_SWIPE_TRANSITION_NAME = 'edge-swipe';

const SURFACE_ID = 'root';
const FIXED_SELECTOR = '.fixed';
const RESET_LIMIT_MS = 1000;

interface Gesture {
    readonly id: number;
    readonly startX: number;
    readonly startY: number;
    intent: EdgeSwipeIntent;
    offset: number;
    samples: VelocitySample[];
}

const surfaceOf = (): HTMLElement | null => document.getElementById(SURFACE_ID);

const findTouch = (list: TouchList, id: number): Touch | undefined =>
    Array.from(list).find(touch => touch.identifier === id);

const place = (surface: HTMLElement, offset: number, settleMs = 0) => {
    surface.style.transition = settleMs > 0 ? `transform ${settleMs}ms cubic-bezier(0.32, 0.72, 0, 1)` : 'none';
    surface.style.transform = `translate3d(${offset}px, 0, 0)`;
};

let pinned: HTMLElement[] = [];

const engage = (surface: HTMLElement, offset: number) => {
    document.documentElement.setAttribute(EDGE_SWIPE_ATTRIBUTE, '');
    const fixed = Array.from(surface.querySelectorAll<HTMLElement>(FIXED_SELECTOR)).filter(
        element => getComputedStyle(element).position === 'fixed'
    );
    const before = fixed.map(element => element.getBoundingClientRect().top);
    place(surface, offset);
    pinned = fixed.filter((element, index) => {
        const shift = before[index] - element.getBoundingClientRect().top;
        if (Math.abs(shift) < 0.5) return false;
        element.style.translate = `0 ${shift}px`;
        return true;
    });
};

const release = (surface: HTMLElement) => {
    surface.style.transition = '';
    surface.style.transform = '';
    surface.style.viewTransitionName = '';
    for (const element of pinned) element.style.translate = '';
    pinned = [];
    document.documentElement.removeAttribute(EDGE_SWIPE_ATTRIBUTE);
};

const endLeaving = () => document.documentElement.removeAttribute(EDGE_SWIPE_LEAVING_ATTRIBUTE);

interface Owner {
    readonly navigate: { current: NavigateWithTransitionFn };
    readonly isBlocked: { current: () => boolean };
}

const owners: Owner[] = [];
const currentOwner = (): Owner | undefined => owners[owners.length - 1];

const installListeners = (): (() => void) => {
    let gesture: Gesture | null = null;
    let settling: ReturnType<typeof setTimeout> | undefined;

    const goBack = (surface: HTMLElement, offset: number) => {
        const owner = currentOwner();
        if (!owner) {
            release(surface);
            return;
        }
        const width = window.innerWidth;
        noteRewindStarted();

        if (!isViewTransitionSupported()) {
            place(surface, width, EDGE_SWIPE_SETTLE_MS);
            settling = setTimeout(() => {
                release(surface);
                void owner.navigate.current(-1, { transition: false });
            }, EDGE_SWIPE_SETTLE_MS);
            return;
        }

        let released = false;
        const releaseOnce = () => {
            if (released) return;
            released = true;
            window.removeEventListener('popstate', releaseOnce);
            clearTimeout(limit);
            release(surface);
        };
        window.addEventListener('popstate', releaseOnce);
        const limit = setTimeout(releaseOnce, RESET_LIMIT_MS);
        surface.style.viewTransitionName = EDGE_SWIPE_TRANSITION_NAME;
        document.documentElement.setAttribute(EDGE_SWIPE_LEAVING_ATTRIBUTE, '');
        void owner.navigate
            .current(-1, { customization: { duration: remainingDuration(offset, width) } })
            .finally(() => {
                releaseOnce();
                endLeaving();
            });
    };

    const settleBack = (surface: HTMLElement) => {
        place(surface, 0, EDGE_SWIPE_SETTLE_MS);
        settling = setTimeout(() => release(surface), EDGE_SWIPE_SETTLE_MS);
    };

    const onStart = (event: TouchEvent) => {
        if (gesture || event.touches.length !== 1) return;
        const touch = event.touches[0];
        if (!startsAtEdge(touch.clientX)) return;
        if (document.documentElement.hasAttribute('data-page-transition')) return;
        if (currentOwner()?.isBlocked.current() !== false || !canGoBackInApp()) return;
        gesture = {
            id: touch.identifier,
            startX: touch.clientX,
            startY: touch.clientY,
            intent: 'pending',
            offset: 0,
            samples: [{ x: touch.clientX, t: performance.now() }],
        };
    };

    const onMove = (event: TouchEvent) => {
        if (!gesture) return;
        const touch = findTouch(event.changedTouches, gesture.id);
        if (!touch) return;
        const dx = touch.clientX - gesture.startX;

        if (gesture.intent === 'pending') {
            gesture.intent = readIntent(dx, touch.clientY - gesture.startY);
            if (gesture.intent === 'abandon') {
                gesture = null;
                return;
            }
            if (gesture.intent === 'pending') return;
            clearTimeout(settling);
        }

        event.preventDefault();
        event.stopPropagation();
        const surface = surfaceOf();
        if (!surface) return;
        const firstMove = !document.documentElement.hasAttribute(EDGE_SWIPE_ATTRIBUTE);
        gesture.offset = dragOffset(dx, window.innerWidth);
        gesture.samples.push({ x: touch.clientX, t: performance.now() });
        if (gesture.samples.length > 8) gesture.samples.shift();
        if (firstMove) engage(surface, gesture.offset);
        else place(surface, gesture.offset);
    };

    const onEnd = (event: TouchEvent) => {
        if (!gesture || !findTouch(event.changedTouches, gesture.id)) return;
        const ended = gesture;
        gesture = null;
        if (ended.intent !== 'engage') return;
        const last = ended.samples[ended.samples.length - 1];
        ended.samples.push({ x: last.x, t: performance.now() });

        event.preventDefault();
        const surface = surfaceOf();
        if (!surface) return;
        const commits =
            event.type === 'touchend' &&
            shouldCommit(ended.offset, velocityOf(ended.samples), window.innerWidth) &&
            canGoBackInApp();
        if (commits) goBack(surface, ended.offset);
        else settleBack(surface);
    };

    window.addEventListener('touchstart', onStart, { capture: true, passive: true });
    window.addEventListener('touchmove', onMove, { capture: true, passive: false });
    window.addEventListener('touchend', onEnd, { capture: true, passive: false });
    window.addEventListener('touchcancel', onEnd, { capture: true, passive: false });

    return () => {
        window.removeEventListener('touchstart', onStart, { capture: true });
        window.removeEventListener('touchmove', onMove, { capture: true });
        window.removeEventListener('touchend', onEnd, { capture: true });
        window.removeEventListener('touchcancel', onEnd, { capture: true });
        clearTimeout(settling);
        const surface = surfaceOf();
        if (surface && document.documentElement.hasAttribute(EDGE_SWIPE_ATTRIBUTE)) release(surface);
        endLeaving();
        gesture = null;
    };
};

let uninstall: (() => void) | undefined;

const register = (owner: Owner): (() => void) => {
    owners.push(owner);
    if (owners.length === 1) uninstall = installListeners();
    return () => {
        const index = owners.indexOf(owner);
        if (index >= 0) owners.splice(index, 1);
        if (owners.length === 0) {
            uninstall?.();
            uninstall = undefined;
        }
    };
};

export const useEdgeSwipeBack = (isBlocked: () => boolean): void => {
    const pageDrawsSwipe = runtime.appShell.backGesture?.edgeSwipe === 'browser';
    const latestNavigate = useNavigateWithTransition();
    const navigate = useRef(latestNavigate);
    navigate.current = latestNavigate;
    const blocked = useRef(isBlocked);
    blocked.current = isBlocked;

    // ratchet-allow useEffect -- window touch listeners are an external subscription torn down on unmount
    useEffect(() => {
        if (!pageDrawsSwipe) return;
        return register({ navigate, isBlocked: blocked });
    }, [pageDrawsSwipe]);
};
