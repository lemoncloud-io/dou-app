import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { PullToRefresh } from '../layout/PullToRefresh';
import * as reducedMotion from '../motion/prefersReducedMotion';
import { SwipeActionRow, type SwipeAction } from './SwipeActionRow';
import { SWIPE_ACTION_WIDTH, SWIPE_FLICK_VELOCITY, type SwipeSide } from './swipePhysics';

const touch = (clientX: number, clientY = 0, identifier = 1) => ({ touches: [{ identifier, clientX, clientY }] });

const FRAME_MS = 16;
const SLOW_DRAG_PX_PER_MS = 0.1;

let clock = 0;

beforeEach(() => {
    clock = 1000;
    jest.spyOn(performance, 'now').mockImplementation(() => clock);
});

afterEach(() => {
    jest.restoreAllMocks();
});

const drag = (node: HTMLElement, toX: number, pxPerMs = SLOW_DRAG_PX_PER_MS) => {
    const direction = Math.sign(toX);
    const distance = Math.abs(toX);
    let travelled = 10;
    fireEvent.touchStart(node, touch(0));
    fireEvent.touchMove(node, touch(direction * travelled));
    while (travelled < distance) {
        const step = Math.min(pxPerMs * FRAME_MS, distance - travelled);
        travelled += step;
        clock += step / pxPerMs;
        fireEvent.touchMove(node, touch(direction * travelled));
    }
    fireEvent.touchEnd(node, { touches: [] });
};

const action = (key: string, onSelect = jest.fn()): SwipeAction => ({ key, label: key, onSelect });

interface HarnessProps {
    leading?: SwipeAction[];
    trailing?: SwipeAction[];
    initialOpen?: SwipeSide | null;
    onReveal?: (side: SwipeSide) => void;
    onOpenChange?: (side: SwipeSide | null) => void;
    onContentClick?: () => void;
    held?: boolean;
}

const Harness = ({
    leading,
    trailing,
    initialOpen = null,
    onReveal,
    onOpenChange,
    onContentClick,
    held,
}: HarnessProps) => {
    const [open, setOpen] = React.useState<SwipeSide | null>(initialOpen);
    return (
        <>
            <SwipeActionRow
                leadingActions={leading}
                trailingActions={trailing}
                open={open}
                onOpenChange={side => {
                    onOpenChange?.(side);
                    setOpen(side);
                }}
                onReveal={onReveal}
                held={held}
            >
                <button type="button" onClick={onContentClick}>
                    content
                </button>
            </SwipeActionRow>
            <button type="button" data-testid="outside">
                outside
            </button>
        </>
    );
};

const content = () => screen.getByRole('button', { name: 'content' });

describe('SwipeActionRow', () => {
    it('opens the trailing side on a left swipe past half its width', () => {
        const onOpenChange = jest.fn();
        render(<Harness trailing={[action('mute'), action('leave')]} onOpenChange={onOpenChange} />);

        act(() => drag(content(), -SWIPE_ACTION_WIDTH * 1.5));

        expect(onOpenChange).toHaveBeenLastCalledWith('trailing');
        expect(screen.getByRole('button', { name: 'leave' })).toHaveAttribute('tabindex', '0');
    });

    it('opens the leading side on a right swipe', () => {
        const onOpenChange = jest.fn();
        render(<Harness leading={[action('pin')]} onOpenChange={onOpenChange} />);

        act(() => drag(content(), SWIPE_ACTION_WIDTH));

        expect(onOpenChange).toHaveBeenLastCalledWith('leading');
    });

    it('stays closed when released short of half', () => {
        const onOpenChange = jest.fn();
        render(<Harness leading={[action('pin')]} onOpenChange={onOpenChange} />);

        act(() => drag(content(), 20));

        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('opens on a flick over the same distance', () => {
        const onOpenChange = jest.fn();
        render(<Harness leading={[action('pin')]} onOpenChange={onOpenChange} />);

        act(() => drag(content(), 20, SWIPE_FLICK_VELOCITY * 1.2));

        expect(onOpenChange).toHaveBeenLastCalledWith('leading');
    });

    it('leaves a mostly vertical touch to the scroll', () => {
        const onOpenChange = jest.fn();
        render(<Harness trailing={[action('leave')]} onOpenChange={onOpenChange} />);

        fireEvent.touchStart(content(), touch(0));
        const notCancelled = fireEvent.touchMove(content(), touch(-6, 30));
        fireEvent.touchMove(content(), touch(-200, 40));
        fireEvent.touchEnd(content(), { touches: [] });

        expect(notCancelled).toBe(true);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('cancels the native move once it is a swipe, so the list does not scroll underneath', () => {
        render(<Harness trailing={[action('leave')]} />);

        fireEvent.touchStart(content(), touch(0));
        fireEvent.touchMove(content(), touch(-10));
        const notCancelled = fireEvent.touchMove(content(), touch(-40));

        expect(notCancelled).toBe(false);
    });

    it('reports a reveal once when the drag crosses the open point, not again on the way back', () => {
        const onReveal = jest.fn();
        render(<Harness trailing={[action('mute'), action('leave')]} onReveal={onReveal} />);

        act(() => {
            fireEvent.touchStart(content(), touch(0));
            fireEvent.touchMove(content(), touch(-10));
            fireEvent.touchMove(content(), touch(-10 - SWIPE_ACTION_WIDTH * 1.2));
            fireEvent.touchMove(content(), touch(-10 - SWIPE_ACTION_WIDTH * 1.5));
            fireEvent.touchMove(content(), touch(-10 - 20));
            fireEvent.touchEnd(content(), { touches: [] });
        });

        expect(onReveal).toHaveBeenCalledTimes(1);
        expect(onReveal).toHaveBeenCalledWith('trailing');
    });

    it('closes the row and then runs the action it was tapped for', () => {
        const onSelect = jest.fn();
        const onOpenChange = jest.fn();
        render(<Harness trailing={[action('leave', onSelect)]} initialOpen="trailing" onOpenChange={onOpenChange} />);

        fireEvent.click(screen.getByRole('button', { name: 'leave' }));

        expect(onOpenChange).toHaveBeenCalledWith(null);
        expect(onSelect).toHaveBeenCalledTimes(1);
    });

    it('closes on a tap on the content of an open row without passing the tap on', () => {
        const onContentClick = jest.fn();
        const onOpenChange = jest.fn();
        render(
            <Harness
                trailing={[action('leave')]}
                initialOpen="trailing"
                onOpenChange={onOpenChange}
                onContentClick={onContentClick}
            />
        );

        fireEvent.click(content());

        expect(onOpenChange).toHaveBeenCalledWith(null);
        expect(onContentClick).not.toHaveBeenCalled();
    });

    it('passes a tap on a closed row through', () => {
        const onContentClick = jest.fn();
        render(<Harness trailing={[action('leave')]} onContentClick={onContentClick} />);

        fireEvent.click(content());

        expect(onContentClick).toHaveBeenCalledTimes(1);
    });

    it('swallows the click that ends a swipe', () => {
        const onContentClick = jest.fn();
        render(<Harness trailing={[action('leave')]} onContentClick={onContentClick} />);

        act(() => drag(content(), -SWIPE_ACTION_WIDTH));
        fireEvent.click(content());

        expect(onContentClick).not.toHaveBeenCalled();
    });

    it('closes on a touch elsewhere and swallows the click that touch becomes', () => {
        const onOpenChange = jest.fn();
        const onOutsideClick = jest.fn();
        render(<Harness trailing={[action('leave')]} initialOpen="trailing" onOpenChange={onOpenChange} />);
        const outside = screen.getByTestId('outside');
        outside.addEventListener('click', onOutsideClick);

        act(() => {
            fireEvent.touchStart(outside, touch(0));
        });
        fireEvent.click(outside);

        expect(onOpenChange).toHaveBeenCalledWith(null);
        expect(onOutsideClick).not.toHaveBeenCalled();
    });

    it('closes an open row when a scroll starts on it', () => {
        const onOpenChange = jest.fn();
        render(<Harness trailing={[action('leave')]} initialOpen="trailing" onOpenChange={onOpenChange} />);

        act(() => {
            fireEvent.touchStart(content(), touch(0));
            fireEvent.touchMove(content(), touch(0, 30));
        });

        expect(onOpenChange).toHaveBeenCalledWith(null);
    });

    it('keeps the actions of a closed side out of the tab order and the accessibility tree', () => {
        render(<Harness leading={[action('pin')]} trailing={[action('leave')]} initialOpen="leading" />);

        expect(screen.getByRole('button', { name: 'pin' })).toHaveAttribute('tabindex', '0');
        expect(screen.queryByRole('button', { name: 'leave' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'leave', hidden: true })).toHaveAttribute('tabindex', '-1');
    });

    it('holds back a sideways-leaning move still inside the slop, so WebKit cannot start a pan', () => {
        render(<Harness trailing={[action('leave')]} />);

        fireEvent.touchStart(content(), touch(0));
        const notCancelled = fireEvent.touchMove(content(), touch(-3, 1));

        expect(notCancelled).toBe(false);
    });

    it('closes on a tap that comes right after the swipe that opened it', () => {
        const onOpenChange = jest.fn();
        render(<Harness trailing={[action('leave')]} onOpenChange={onOpenChange} />);

        act(() => drag(content(), -SWIPE_ACTION_WIDTH));
        expect(onOpenChange).toHaveBeenLastCalledWith('trailing');
        fireEvent.touchStart(content(), touch(0));
        fireEvent.touchEnd(content(), { touches: [] });
        fireEvent.click(content());

        expect(onOpenChange).toHaveBeenLastCalledWith(null);
    });

    it('leaves a touch the surrounding pull-to-refresh already claimed', () => {
        const onOpenChange = jest.fn();
        render(
            <PullToRefresh data-testid="list" onRefresh={jest.fn()}>
                <SwipeActionRow trailingActions={[action('leave')]} onOpenChange={onOpenChange}>
                    <span>content</span>
                </SwipeActionRow>
            </PullToRefresh>
        );
        const row = screen.getByText('content');

        act(() => {
            fireEvent.touchStart(row, touch(0));
            fireEvent.touchMove(row, touch(2, 6));
            fireEvent.touchMove(row, touch(10, 7));
            fireEvent.touchMove(row, touch(-80, 8));
            fireEvent.touchEnd(row, { touches: [] });
        });

        expect(onOpenChange).not.toHaveBeenCalled();
        expect(row.parentElement).not.toHaveAttribute('style');
    });

    it('does nothing when disabled', () => {
        const onOpenChange = jest.fn();
        render(
            <SwipeActionRow trailingActions={[action('leave')]} onOpenChange={onOpenChange} disabled>
                <span>content</span>
            </SwipeActionRow>
        );

        act(() => drag(screen.getByText('content'), -SWIPE_ACTION_WIDTH));

        expect(onOpenChange).not.toHaveBeenCalled();
    });
});

describe('SwipeActionRow motion', () => {
    let animate: jest.Mock;

    const fakeAnimation = () => {
        const animation = {
            currentTime: 0 as number | null,
            cancel: jest.fn(),
            onfinish: null as (() => void) | null,
            finished: Promise.resolve(),
        };
        return animation;
    };

    beforeEach(() => {
        animate = jest.fn(() => fakeAnimation());
        (HTMLElement.prototype as unknown as { animate: jest.Mock }).animate = animate;
    });

    afterEach(() => {
        delete (HTMLElement.prototype as unknown as { animate?: jest.Mock }).animate;
    });

    const flick = (node: HTMLElement, distance: number, durationMs: number) => {
        fireEvent.touchStart(node, touch(0));
        fireEvent.touchMove(node, touch(Math.sign(distance) * 10));
        clock += durationMs;
        fireEvent.touchMove(node, touch(Math.sign(distance) * 10 + distance));
        fireEvent.touchEnd(node, { touches: [] });
    };

    it('opens on a quick flick that a slow drag of the same length would not', () => {
        const slow = jest.fn();
        const { unmount } = render(<Harness trailing={[action('mute'), action('leave')]} onOpenChange={slow} />);
        act(() => {
            fireEvent.touchStart(content(), touch(0));
            fireEvent.touchMove(content(), touch(-10));
            clock += 100;
            fireEvent.touchMove(content(), touch(-40));
            clock += 200;
            fireEvent.touchEnd(content(), { touches: [] });
        });
        expect(slow).not.toHaveBeenCalled();
        unmount();

        const quick = jest.fn();
        render(<Harness trailing={[action('mute'), action('leave')]} onOpenChange={quick} />);
        act(() => flick(content(), -30, 40));

        expect(quick).toHaveBeenLastCalledWith('trailing');
    });

    it('closes on a flick back even from far open', () => {
        const onOpenChange = jest.fn();
        render(
            <Harness trailing={[action('mute'), action('leave')]} initialOpen="trailing" onOpenChange={onOpenChange} />
        );

        act(() => flick(content(), 30, 40));

        expect(onOpenChange).toHaveBeenLastCalledWith(null);
    });

    it('springs the content and every action along one trajectory on release', () => {
        render(<Harness trailing={[action('mute'), action('leave')]} />);

        act(() => flick(content(), -60, 40));

        const calls = animate.mock.calls as [Keyframe[], KeyframeAnimationOptions][];
        expect(calls).toHaveLength(3);
        const [contentFrames, timing] = calls[0];
        expect(contentFrames.length).toBeGreaterThan(2);
        expect(contentFrames[contentFrames.length - 1]).toEqual({
            transform: `translateX(${-SWIPE_ACTION_WIDTH * 2}px)`,
        });
        expect(timing.easing).toBe('linear');
        expect(
            calls.every(
                ([frames, options]) => frames.length === contentFrames.length && options.duration === timing.duration
            )
        ).toBe(true);
    });

    it('snaps without animating under reduced motion', () => {
        jest.spyOn(reducedMotion, 'prefersReducedMotion').mockReturnValue(true);
        render(<Harness trailing={[action('leave')]} />);

        act(() => flick(content(), -60, 40));

        expect(animate).not.toHaveBeenCalled();
        expect(content().parentElement).toHaveStyle({ transform: `translateX(${-SWIPE_ACTION_WIDTH}px)` });
    });

    it('catches a row mid-spring where it is drawn', () => {
        render(<Harness trailing={[action('leave')]} />);
        act(() => flick(content(), -60, 40));
        const running = animate.mock.results[0].value as ReturnType<typeof fakeAnimation>;
        running.currentTime = 40;

        act(() => {
            fireEvent.touchStart(content(), touch(0));
        });

        expect(running.cancel).toHaveBeenCalled();
        const drawn = content().parentElement?.style.transform ?? '';
        expect(drawn).toMatch(/^translateX\(-\d/);
        expect(drawn).not.toBe(`translateX(${-SWIPE_ACTION_WIDTH}px)`);
    });

    it('springs a row caught mid-spring back to where it rests when the touch is only a tap', () => {
        render(<Harness trailing={[action('leave')]} />);
        act(() => flick(content(), -60, 40));
        const running = animate.mock.results[0].value as ReturnType<typeof fakeAnimation>;
        running.currentTime = 40;
        const before = animate.mock.calls.length;

        act(() => {
            fireEvent.touchStart(content(), touch(0));
            fireEvent.touchEnd(content(), { touches: [] });
        });

        expect(animate.mock.calls.length).toBeGreaterThan(before);
        const frames = animate.mock.calls[before][0] as Keyframe[];
        expect(frames[frames.length - 1].transform).toBe(`translateX(${-SWIPE_ACTION_WIDTH}px)`);
    });

    it('springs a row caught mid-spring back to rest when the touch turns into a scroll', () => {
        render(<Harness trailing={[action('leave')]} />);
        act(() => flick(content(), -60, 40));
        const running = animate.mock.results[0].value as ReturnType<typeof fakeAnimation>;
        running.currentTime = 40;
        const before = animate.mock.calls.length;

        act(() => {
            fireEvent.touchStart(content(), touch(0, 0));
            fireEvent.touchMove(content(), touch(1, 30));
        });

        expect(animate.mock.calls.length).toBeGreaterThan(before);
    });

    it('does not throw the row toward a side that has no actions', () => {
        render(<Harness trailing={[action('leave')]} />);

        act(() => flick(content(), 60, 20));

        expect(animate).not.toHaveBeenCalled();
        expect(content().parentElement?.style.transform ?? '').toBe('');
    });

    it('keeps the row open for an action that asks to, such as a leave waiting for confirmation', () => {
        const onSelect = jest.fn();
        const onOpenChange = jest.fn();
        render(
            <Harness
                trailing={[{ ...action('leave', onSelect), keepsOpen: true }]}
                initialOpen="trailing"
                onOpenChange={onOpenChange}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: 'leave' }));

        expect(onSelect).toHaveBeenCalledTimes(1);
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('stays put while held: no close on a touch elsewhere or a tap on the content', () => {
        const onOpenChange = jest.fn();
        const onContentClick = jest.fn();
        render(
            <Harness
                trailing={[action('leave')]}
                initialOpen="trailing"
                held
                onOpenChange={onOpenChange}
                onContentClick={onContentClick}
            />
        );

        act(() => {
            fireEvent.touchStart(screen.getByTestId('outside'), touch(0));
        });
        fireEvent.click(content());

        expect(onOpenChange).not.toHaveBeenCalled();
        expect(onContentClick).not.toHaveBeenCalled();
    });

    it('slides a dismissed row out, collapses it, then reports it gone', async () => {
        const onDismissed = jest.fn();
        const { rerender } = render(
            <SwipeActionRow trailingActions={[action('leave')]} open="trailing" onDismissed={onDismissed}>
                <span>content</span>
            </SwipeActionRow>
        );
        animate.mockClear();

        rerender(
            <SwipeActionRow trailingActions={[action('leave')]} open="trailing" dismissed onDismissed={onDismissed}>
                <span>content</span>
            </SwipeActionRow>
        );
        await act(async () => {
            await Promise.resolve();
            await Promise.resolve();
        });

        const targets = animate.mock.contexts as HTMLElement[];
        expect(targets[0]).toBe(screen.getByText('content').parentElement);
        expect((animate.mock.calls[2][0] as Keyframe[])[1]).toEqual({ height: '0px' });
        expect(targets[2]).toBe(screen.getByText('content').parentElement?.parentElement);
        expect(onDismissed).toHaveBeenCalledTimes(1);
    });

    it('reports a dismissed row gone at once under reduced motion', () => {
        jest.spyOn(reducedMotion, 'prefersReducedMotion').mockReturnValue(true);
        const onDismissed = jest.fn();

        render(
            <SwipeActionRow trailingActions={[action('leave')]} dismissed onDismissed={onDismissed}>
                <span>content</span>
            </SwipeActionRow>
        );

        expect(onDismissed).toHaveBeenCalledTimes(1);
        expect(animate).not.toHaveBeenCalled();
    });
});
