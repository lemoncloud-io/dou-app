import * as React from 'react';

import { cn } from '@chatic/design-system-primitives';

import { TOUCH_DIRECTION_SLOP } from '../layout/PullToRefresh';
import { prefersReducedMotion } from '../motion/prefersReducedMotion';
import { sampleTrajectory, springTrajectory, type SpringTrajectory } from '../motion/spring';
import { MOTION_DURATION_MS, MOTION_EASING } from '../motion/tokens';
import {
    resolveSwipeOffset,
    resolveSwipeRelease,
    SWIPE_ACTION_WIDTH,
    SWIPE_SPRING,
    swipeRevealFrame,
    swipeVelocity,
    trackSwipeSample,
    type SwipeSample,
    type SwipeSide,
} from './swipePhysics';

export interface SwipeAction {
    key: string;
    label: string;
    icon?: React.ReactNode;
    tone?: 'neutral' | 'accent' | 'destructive';
    keepsOpen?: boolean;
    onSelect: () => void;
}

export interface SwipeActionRowProps {
    leadingActions?: SwipeAction[];
    trailingActions?: SwipeAction[];
    open?: SwipeSide | null;
    onOpenChange?: (side: SwipeSide | null) => void;
    onReveal?: (side: SwipeSide) => void;
    held?: boolean;
    dismissed?: boolean;
    onDismissed?: () => void;
    disabled?: boolean;
    className?: string;
    children: React.ReactNode;
}

const DIRECTION_SLOP = TOUCH_DIRECTION_SLOP;
const CLICK_SWALLOW_MS = 500;
const SIDES: SwipeSide[] = ['leading', 'trailing'];

const CIRCLE_CLASS: Record<NonNullable<SwipeAction['tone']>, string> = {
    neutral: 'bg-muted text-foreground',
    accent: 'bg-primary/[0.18] text-primary-ink',
    destructive: 'bg-destructive/[0.12] text-destructive',
};

const LABEL_CLASS: Record<NonNullable<SwipeAction['tone']>, string> = {
    neutral: 'text-muted-foreground',
    accent: 'text-muted-foreground',
    destructive: 'text-destructive',
};

type Gesture = {
    id: number;
    target: EventTarget;
    startX: number;
    startY: number;
    base: number;
    swiping: boolean;
    offset: number;
    armed: SwipeSide | null;
    samples: SwipeSample[];
};

type Motion = {
    animations: Animation[];
    trajectory: SpringTrajectory;
    startedAt: number;
};

const translate = (offset: number): string => `translateX(${offset}px)`;

export const SwipeActionRow = ({
    leadingActions = [],
    trailingActions = [],
    open = null,
    onOpenChange,
    onReveal,
    held = false,
    dismissed = false,
    onDismissed,
    disabled = false,
    className,
    children,
}: SwipeActionRowProps) => {
    const leadingWidth = leadingActions.length * SWIPE_ACTION_WIDTH;
    const trailingWidth = trailingActions.length * SWIPE_ACTION_WIDTH;
    const restOffset = open === 'leading' ? leadingWidth : open === 'trailing' ? -trailingWidth : 0;

    const rootRef = React.useRef<HTMLDivElement | null>(null);
    const contentRef = React.useRef<HTMLDivElement | null>(null);
    const buttonsRef = React.useRef<Record<SwipeSide, (HTMLButtonElement | null)[]>>({ leading: [], trailing: [] });
    const offsetRef = React.useRef(restOffset);
    const targetRef = React.useRef(restOffset);
    const motionRef = React.useRef<Motion | null>(null);
    const draggingRef = React.useRef(false);
    const swallowClicksUntil = React.useRef(0);
    buttonsRef.current.leading.length = leadingActions.length;
    buttonsRef.current.trailing.length = trailingActions.length;

    const buttonFrames = (offset: number, reduced: boolean): [HTMLElement, Keyframe][] => {
        const frames: [HTMLElement, Keyframe][] = [];
        for (const side of SIDES) {
            const buttons = buttonsRef.current[side];
            const exposed = side === 'leading' ? offset : -offset;
            const direction = side === 'leading' ? 1 : -1;
            buttons.forEach((button, index) => {
                if (!button) return;
                const fromEdge = side === 'leading' ? index : buttons.length - 1 - index;
                const frame = swipeRevealFrame(exposed, buttons.length, fromEdge, reduced);
                frames.push([
                    button,
                    {
                        transform: `translateX(${direction * frame.shift}px) scale(${frame.scale})`,
                        opacity: frame.opacity,
                    },
                ]);
            });
        }
        return frames;
    };

    const paint = (offset: number) => {
        offsetRef.current = offset;
        const content = contentRef.current;
        if (content) {
            if (offset === 0) content.removeAttribute('style');
            else content.style.transform = translate(offset);
        }
        for (const [button, frame] of buttonFrames(offset, prefersReducedMotion())) {
            button.style.transform = String(frame.transform);
            button.style.opacity = String(frame.opacity);
        }
    };

    const stop = () => {
        const motion = motionRef.current;
        if (!motion) return;
        motionRef.current = null;
        const current = motion.animations[0]?.currentTime;
        const elapsed = typeof current === 'number' ? current : performance.now() - motion.startedAt;
        const offset = sampleTrajectory(motion.trajectory, elapsed);
        for (const animation of motion.animations) animation.cancel();
        paint(offset);
    };

    const animateTo = (target: number, velocity = 0) => {
        stop();
        targetRef.current = target;
        const from = offsetRef.current;
        const content = contentRef.current;
        const reduced = prefersReducedMotion();
        if (reduced || !content || typeof content.animate !== 'function' || (from === target && velocity === 0)) {
            paint(target);
            return;
        }
        const trajectory = springTrajectory({ from, to: target, velocity, ...SWIPE_SPRING, overshoot: target !== 0 });
        const timing: KeyframeAnimationOptions = { duration: trajectory.durationMs, easing: 'linear' };
        const perButton = new Map<HTMLElement, Keyframe[]>();
        for (const offset of trajectory.positions) {
            for (const [button, frame] of buttonFrames(offset, reduced)) {
                const frames = perButton.get(button) ?? [];
                frames.push(frame);
                perButton.set(button, frames);
            }
        }
        paint(target);
        const animations = [
            content.animate(
                trajectory.positions.map(offset => ({ transform: translate(offset) })),
                timing
            ),
            ...[...perButton].map(([button, frames]) => button.animate(frames, timing)),
        ];
        const motion: Motion = { animations, trajectory, startedAt: performance.now() };
        motionRef.current = motion;
        animations[0].onfinish = () => {
            if (motionRef.current === motion) motionRef.current = null;
        };
    };

    const latest = React.useRef({
        restOffset,
        leadingWidth,
        trailingWidth,
        open,
        onOpenChange,
        onReveal,
        onDismissed,
        animateTo,
        stop,
        paint,
    });
    latest.current = {
        restOffset,
        leadingWidth,
        trailingWidth,
        open,
        onOpenChange,
        onReveal,
        onDismissed,
        animateTo,
        stop,
        paint,
    };

    const hasActions = leadingWidth > 0 || trailingWidth > 0;

    React.useLayoutEffect(() => {
        if (!motionRef.current && !draggingRef.current) paint(offsetRef.current);
    });

    React.useLayoutEffect(() => {
        if (draggingRef.current || dismissed) return;
        if (targetRef.current === restOffset && (motionRef.current || offsetRef.current === restOffset)) return;
        latest.current.animateTo(restOffset);
    }, [restOffset, dismissed]);

    React.useEffect(() => {
        const node = contentRef.current;
        if (!node || disabled || held || dismissed || !hasActions) return;

        let gesture: Gesture | null = null;

        const findTouch = (list: TouchList, id: number): Touch | null => {
            for (let index = 0; index < list.length; index += 1) {
                if (list[index].identifier === id) return list[index];
            }
            return null;
        };

        const stopFollowing = (target: EventTarget | undefined) => {
            if (!target) return;
            target.removeEventListener('touchmove', handleMove as EventListener);
            target.removeEventListener('touchend', handleEnd as EventListener);
            target.removeEventListener('touchcancel', handleCancel);
        };

        const settleAtRest = () => {
            if (offsetRef.current !== latest.current.restOffset) latest.current.animateTo(latest.current.restOffset);
        };

        const abandon = (settle = true) => {
            const wasSwiping = gesture?.swiping === true;
            stopFollowing(gesture?.target);
            gesture = null;
            draggingRef.current = false;
            if (wasSwiping) latest.current.animateTo(latest.current.restOffset);
            else if (settle) settleAtRest();
        };

        const handleStart = (event: TouchEvent) => {
            if (gesture || event.touches.length !== 1) return;
            swallowClicksUntil.current = 0;
            latest.current.stop();
            const touch = event.touches[0];
            const target = event.target ?? node;
            gesture = {
                id: touch.identifier,
                target,
                startX: touch.clientX,
                startY: touch.clientY,
                base: offsetRef.current,
                swiping: false,
                offset: offsetRef.current,
                armed: latest.current.open,
                samples: [],
            };
            target.addEventListener('touchmove', handleMove as EventListener, { passive: false });
            target.addEventListener('touchend', handleEnd as EventListener);
            target.addEventListener('touchcancel', handleCancel);
        };

        const handleMove = (event: TouchEvent) => {
            if (!gesture) return;
            if (event.touches.length > 1) {
                abandon();
                return;
            }
            const touch = findTouch(event.touches, gesture.id);
            if (!touch) return;
            const deltaX = touch.clientX - gesture.startX;
            const deltaY = touch.clientY - gesture.startY;
            if (!gesture.swiping) {
                if (Math.max(Math.abs(deltaX), Math.abs(deltaY)) < DIRECTION_SLOP) {
                    if (Math.abs(deltaX) > Math.abs(deltaY) && event.cancelable) event.preventDefault();
                    return;
                }
                if (Math.abs(deltaX) <= Math.abs(deltaY)) {
                    abandon();
                    if (latest.current.open) latest.current.onOpenChange?.(null);
                    return;
                }
                gesture.swiping = true;
                gesture.startX = touch.clientX;
                draggingRef.current = true;
            }
            if (event.cancelable) event.preventDefault();
            gesture.samples = trackSwipeSample(gesture.samples, { time: performance.now(), x: touch.clientX });
            const { leadingWidth: leading, trailingWidth: trailing } = latest.current;
            const offset = resolveSwipeOffset(gesture.base + touch.clientX - gesture.startX, leading, trailing);
            gesture.offset = offset;
            latest.current.paint(offset);
            const armed = resolveSwipeRelease(offset, leading, trailing);
            if (armed !== gesture.armed) {
                gesture.armed = armed;
                if (armed) latest.current.onReveal?.(armed);
            }
        };

        const handleEnd = (event: TouchEvent) => {
            if (!gesture || findTouch(event.touches, gesture.id)) return;
            const ended = gesture;
            stopFollowing(ended.target);
            gesture = null;
            draggingRef.current = false;
            if (!ended.swiping) {
                settleAtRest();
                return;
            }
            swallowClicksUntil.current = performance.now() + CLICK_SWALLOW_MS;
            const { leadingWidth: leading, trailingWidth: trailing, open: current } = latest.current;
            const velocity = swipeVelocity(ended.samples, performance.now());
            const side = resolveSwipeRelease(ended.offset, leading, trailing, velocity);
            const target = side === 'leading' ? leading : side === 'trailing' ? -trailing : 0;
            latest.current.animateTo(target, ended.offset === target ? 0 : velocity);
            if (side !== current) latest.current.onOpenChange?.(side);
        };

        const handleCancel = () => abandon();

        node.addEventListener('touchstart', handleStart, { passive: true });
        return () => {
            node.removeEventListener('touchstart', handleStart);
            abandon(false);
        };
    }, [disabled, held, dismissed, hasActions]);

    React.useEffect(() => {
        if (!open || held || dismissed) return;
        const handleOutside = (event: TouchEvent) => {
            if (rootRef.current?.contains(event.target as Node)) return;
            const swallowUntil = performance.now() + CLICK_SWALLOW_MS;
            const swallow = (click: MouseEvent) => {
                document.removeEventListener('click', swallow, true);
                if (performance.now() > swallowUntil) return;
                click.preventDefault();
                click.stopPropagation();
            };
            document.addEventListener('click', swallow, true);
            setTimeout(() => document.removeEventListener('click', swallow, true), CLICK_SWALLOW_MS);
            latest.current.onOpenChange?.(null);
        };
        document.addEventListener('touchstart', handleOutside, { capture: true, passive: true });
        return () => document.removeEventListener('touchstart', handleOutside, { capture: true });
    }, [open, held, dismissed]);

    React.useLayoutEffect(() => {
        if (!dismissed) return;
        latest.current.stop();
        const root = rootRef.current;
        const content = contentRef.current;
        const finish = () => latest.current.onDismissed?.();
        if (!root || !content || prefersReducedMotion() || typeof root.animate !== 'function') {
            finish();
            return;
        }
        let cancelled = false;
        const leaving = {
            duration: MOTION_DURATION_MS.fast,
            easing: MOTION_EASING.standard,
            fill: 'forwards' as const,
        };
        const slide = content.animate(
            [{ transform: translate(offsetRef.current) }, { transform: translate(-root.offsetWidth) }],
            leaving
        );
        const played: Animation[] = [slide];
        for (const button of [...buttonsRef.current.leading, ...buttonsRef.current.trailing]) {
            if (button) played.push(button.animate([{ opacity: button.style.opacity || 1 }, { opacity: 0 }], leaving));
        }
        slide.finished
            .then(() => {
                if (cancelled) return undefined;
                const collapse = root.animate([{ height: `${root.offsetHeight}px` }, { height: '0px' }], {
                    duration: MOTION_DURATION_MS.base,
                    easing: MOTION_EASING.emphasized,
                    fill: 'forwards',
                });
                played.push(collapse);
                return collapse.finished;
            })
            .then(() => {
                if (!cancelled) finish();
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
            for (const animation of played) animation.cancel();
        };
    }, [dismissed]);

    const handleContentClick = (event: React.MouseEvent) => {
        const justSwiped = performance.now() < swallowClicksUntil.current;
        if (!justSwiped && !open && !held) return;
        event.preventDefault();
        event.stopPropagation();
        if (!justSwiped && !held) onOpenChange?.(null);
    };

    const renderTray = (side: SwipeSide, actions: SwipeAction[]) => {
        if (actions.length === 0) return null;
        const isOpen = open === side;
        return (
            <div aria-hidden={!isOpen} className="pointer-events-none absolute inset-0">
                {actions.map((action, index) => {
                    const tone = action.tone ?? 'neutral';
                    return (
                        <button
                            key={action.key}
                            ref={button => {
                                buttonsRef.current[side][index] = button;
                            }}
                            type="button"
                            tabIndex={isOpen ? 0 : -1}
                            onClick={() => {
                                if (!action.keepsOpen) onOpenChange?.(null);
                                action.onSelect();
                            }}
                            className={cn(
                                'group pointer-events-auto absolute inset-y-0 flex w-[72px] flex-col items-center justify-center gap-1 opacity-0 outline-none',
                                side === 'leading' ? 'left-0' : 'right-0'
                            )}
                        >
                            <span
                                aria-hidden
                                className={cn(
                                    'flex size-10 shrink-0 items-center justify-center rounded-full group-focus-visible:ring-2 group-focus-visible:ring-ring',
                                    CIRCLE_CLASS[tone]
                                )}
                            >
                                {action.icon}
                            </span>
                            <span
                                className={cn(
                                    'max-w-full truncate px-1 text-[11px] font-medium leading-[14px]',
                                    LABEL_CLASS[tone]
                                )}
                            >
                                {action.label}
                            </span>
                        </button>
                    );
                })}
            </div>
        );
    };

    return (
        <div ref={rootRef} className={cn('relative overflow-hidden bg-background', className)}>
            {renderTray('leading', leadingActions)}
            {renderTray('trailing', trailingActions)}
            <div ref={contentRef} onClickCapture={handleContentClick} className="relative touch-pan-y bg-background">
                {children}
            </div>
        </div>
    );
};
