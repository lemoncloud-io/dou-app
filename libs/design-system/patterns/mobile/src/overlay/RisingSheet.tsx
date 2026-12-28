import * as React from 'react';

import { Sheet as Root, SheetContent, SheetTitle } from '@chatic/design-system-primitives/components/ui/sheet';
import { cn, useWideColumn } from '@chatic/design-system-primitives';
import { useToastLift } from '@chatic/design-system-primitives/components/ui/toaster';

import { prefersReducedMotion } from '../motion';
import { clampDragOffset, isPastDragSlop, shouldDismissOnRelease } from './sheetDrag';

const REST_VH = 55;
const FULL_VH = 88;
const DISMISS_MS = 220;
const SETTLE_MS = 180;
const GLIDE_PX = 160;
const TAP_WOBBLE_PX = 5;

type DragPhase = 'idle' | 'dragging' | 'settling' | 'resting' | 'dismissing';

interface TouchDrag {
    startX: number;
    startY: number;
    lastY: number;
    lastAt: number;
    travelPx: number;
    elapsedMs: number;
    claimed: boolean;
    dragging: boolean;
}

export interface RisingSheetHandle {
    rise: () => void;
    toStart: () => void;
    scrollToStart: (element: HTMLElement) => void;
    contentTop: () => number;
}

export interface RisingSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    closeLabel: string;
    header: React.ReactNode;
    children: React.ReactNode;
    handleRef?: React.Ref<RisingSheetHandle>;
    onScroll?: () => void;
}

export const RisingSheet = ({
    open,
    onOpenChange,
    title,
    closeLabel,
    header,
    children,
    handleRef,
    onScroll,
}: RisingSheetProps) => {
    const panel = useWideColumn();
    const panelRef = React.useRef<HTMLDivElement | null>(null);
    const spacerRef = React.useRef<HTMLDivElement | null>(null);
    const headerRef = React.useRef<HTMLDivElement | null>(null);
    const scrollerRef = React.useRef<HTMLDivElement | null>(null);
    const [phase, setPhase] = React.useState<DragPhase>('idle');
    const [offset, setOffset] = React.useState(0);
    const phaseTimer = React.useRef<number | null>(null);
    const onOpenChangeRef = React.useRef(onOpenChange);
    onOpenChangeRef.current = onOpenChange;

    useToastLift(open && !panel ? (window.innerHeight * FULL_VH) / 100 : null);

    React.useImperativeHandle(handleRef, () => {
        const glideTo = (top: number) => {
            const scroller = scrollerRef.current;
            if (!scroller) return;
            if (prefersReducedMotion()) {
                scroller.scrollTop = top;
                return;
            }
            const distance = top - scroller.scrollTop;
            if (Math.abs(distance) > GLIDE_PX * 2) scroller.scrollTop = top - Math.sign(distance) * GLIDE_PX;
            scroller.scrollTo({ top, behavior: 'smooth' });
        };
        return {
            contentTop: () => headerRef.current?.getBoundingClientRect().bottom ?? 0,
            rise: () => {
                const full = spacerRef.current?.offsetHeight ?? 0;
                if (scrollerRef.current && scrollerRef.current.scrollTop < full) scrollerRef.current.scrollTop = full;
            },
            toStart: () => {
                if (scrollerRef.current) scrollerRef.current.scrollTop = spacerRef.current?.offsetHeight ?? 0;
            },
            scrollToStart: element => {
                const scroller = scrollerRef.current;
                if (!scroller) return;
                const stuckBottom = scroller.getBoundingClientRect().top + (headerRef.current?.offsetHeight ?? 0);
                glideTo(scroller.scrollTop + element.getBoundingClientRect().top - stuckBottom);
            },
        };
    }, []);

    const attachScroller = React.useCallback(
        (scroller: HTMLDivElement) => {
            scrollerRef.current = scroller;
            const clearPhaseTimer = () => {
                if (phaseTimer.current !== null) window.clearTimeout(phaseTimer.current);
                phaseTimer.current = null;
            };
            const attachDrag = () => {
                let drag: TouchDrag | null = null;
                let released = false;

                const onTouchStart = (event: TouchEvent) => {
                    if (released) return;
                    if (event.touches.length !== 1) {
                        finish(event.timeStamp, true);
                        return;
                    }
                    const inHeader = !!headerRef.current?.contains(event.target as Node);
                    if (scroller.scrollTop > 0 && !inHeader) return;
                    const touch = event.touches[0];
                    drag = {
                        startX: touch.clientX,
                        startY: touch.clientY,
                        lastY: touch.clientY,
                        lastAt: event.timeStamp,
                        travelPx: 0,
                        elapsedMs: 0,
                        claimed: false,
                        dragging: false,
                    };
                };

                const onTouchMove = (event: TouchEvent) => {
                    if (!drag) return;
                    const touch = event.touches[0];
                    const dy = touch.clientY - drag.startY;
                    if (!drag.claimed) {
                        if (dy < 0 || Math.abs(touch.clientX - drag.startX) > Math.abs(dy)) {
                            drag = null;
                            return;
                        }
                        if (dy === 0) return;
                        drag.claimed = true;
                    }
                    if (dy <= TAP_WOBBLE_PX) event.stopPropagation();
                    else if (event.cancelable) event.preventDefault();
                    drag.travelPx = touch.clientY - drag.lastY;
                    drag.elapsedMs = event.timeStamp - drag.lastAt;
                    drag.lastY = touch.clientY;
                    drag.lastAt = event.timeStamp;
                    if (!drag.dragging && !isPastDragSlop(dy)) return;
                    drag.dragging = true;
                    clearPhaseTimer();
                    setPhase('dragging');
                    setOffset(clampDragOffset(dy));
                };

                const finish = (at: number, cancelled = false) => {
                    const active = drag;
                    drag = null;
                    if (!active?.dragging) return;
                    const height = panelRef.current?.offsetHeight ?? 0;
                    const visible = height - Math.max(0, (spacerRef.current?.offsetHeight ?? 0) - scroller.scrollTop);
                    const dismiss =
                        !cancelled &&
                        shouldDismissOnRelease({
                            offset: clampDragOffset(active.lastY - active.startY),
                            elapsedMs: Math.max(active.elapsedMs, at - active.lastAt),
                            travelPx: active.travelPx,
                            panelHeight: visible,
                        });
                    clearPhaseTimer();
                    if (dismiss) {
                        released = true;
                        setPhase('dismissing');
                        setOffset(height);
                        phaseTimer.current = window.setTimeout(() => onOpenChangeRef.current(false), DISMISS_MS);
                        return;
                    }
                    setPhase('settling');
                    setOffset(0);
                    phaseTimer.current = window.setTimeout(() => setPhase('resting'), SETTLE_MS);
                };
                const onTouchEnd = (event: TouchEvent) => {
                    if (drag?.dragging && event.cancelable) event.preventDefault();
                    finish(event.timeStamp);
                };
                const onTouchCancel = (event: TouchEvent) => finish(event.timeStamp, true);

                scroller.addEventListener('touchstart', onTouchStart, { passive: true });
                scroller.addEventListener('touchmove', onTouchMove, { passive: false });
                scroller.addEventListener('touchend', onTouchEnd);
                scroller.addEventListener('touchcancel', onTouchCancel);
                return () => {
                    scroller.removeEventListener('touchstart', onTouchStart);
                    scroller.removeEventListener('touchmove', onTouchMove);
                    scroller.removeEventListener('touchend', onTouchEnd);
                    scroller.removeEventListener('touchcancel', onTouchCancel);
                };
            };
            const detach = panel ? undefined : attachDrag();
            return () => {
                detach?.();
                clearPhaseTimer();
                scrollerRef.current = null;
                setPhase('idle');
                setOffset(0);
            };
        },
        [panel]
    );

    const driven = phase === 'dragging' || phase === 'settling' || phase === 'dismissing';
    const keyframesOff = phase === 'dismissing' || (phase !== 'idle' && open);
    const transitionDuration = phase === 'dismissing' ? DISMISS_MS : phase === 'settling' ? SETTLE_MS : 0;

    return (
        <Root open={open} onOpenChange={onOpenChange}>
            <SheetContent
                ref={panelRef}
                side="bottom"
                hideClose
                aria-describedby={undefined}
                data-drag-phase={phase === 'idle' ? undefined : phase}
                onOpenAutoFocus={event => {
                    event.preventDefault();
                    panelRef.current?.focus({ preventScroll: true });
                }}
                style={
                    {
                        '--sheet-drag-y': `${offset}px`,
                        height: panel ? 'min(80vh, 720px)' : `calc(${FULL_VH}vh - var(--keyboard-height, 0px))`,
                        bottom: 'var(--keyboard-height, 0px)',
                        ...(driven ? { transitionDuration: `${transitionDuration}ms` } : {}),
                    } as React.CSSProperties
                }
                className={cn(
                    'gap-0 overflow-hidden rounded-t-[20px] border-0 bg-transparent p-0 shadow-none outline-none',
                    '[transform:translateY(var(--sheet-drag-y,0px))]',
                    keyframesOff && '!animate-none',
                    driven && 'transition-transform ease-out'
                )}
            >
                <SheetTitle className="sr-only">{title}</SheetTitle>
                <div
                    ref={attachScroller}
                    data-testid="rising-sheet-scroller"
                    onScroll={onScroll}
                    className="scrollbar-hide h-full overflow-y-auto overscroll-contain"
                >
                    {!panel && (
                        <div
                            ref={spacerRef}
                            aria-hidden
                            data-testid="rising-sheet-spacer"
                            style={{ height: `${FULL_VH - REST_VH}vh` }}
                            onClick={() => onOpenChange(false)}
                        />
                    )}
                    <div className="min-h-full rounded-t-[20px] bg-surface pb-[max(24px,var(--safe-bottom,0px))]">
                        <div ref={headerRef} className="sticky top-0 z-10 rounded-t-[20px] bg-surface">
                            {!panel && (
                                <span
                                    aria-hidden
                                    className="absolute left-1/2 top-[6px] h-[5px] w-9 -translate-x-1/2 rounded-[2.5px] bg-[rgba(60,60,67,0.3)] dark:bg-white/30"
                                />
                            )}
                            {header}
                        </div>
                        {children}
                    </div>
                </div>
                <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface to-transparent"
                />
                <button type="button" onClick={() => onOpenChange(false)} className="sr-only">
                    {closeLabel}
                </button>
            </SheetContent>
        </Root>
    );
};
