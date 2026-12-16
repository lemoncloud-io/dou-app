import { act, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';

import { MOTION_DURATION_MS, MOTION_EASING } from './tokens';
import { usePresence, type PresenceOptions } from './usePresence';

interface FakeAnimation {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    cancel: jest.Mock;
    onfinish: (() => void) | null;
    oncancel: (() => void) | null;
    finish: () => void;
    cancelFromOutside: () => void;
}

const animations: FakeAnimation[] = [];
const originalAnimate = HTMLElement.prototype.animate;
const originalMatchMedia = window.matchMedia;

const ENTER: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const EXIT: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];

const Banner = ({ shown, options }: { shown: boolean; options?: PresenceOptions }) => {
    const { mounted, exiting, ref } = usePresence<HTMLDivElement>(shown, options);
    if (!mounted) return null;
    return <div ref={ref} data-testid="banner" data-exiting={exiting} />;
};

const banner = () => screen.queryByTestId('banner');

beforeEach(() => {
    animations.length = 0;
    window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    HTMLElement.prototype.animate = jest.fn(function (keyframes, options) {
        const animation: FakeAnimation = {
            keyframes: keyframes as Keyframe[],
            options: options as KeyframeAnimationOptions,
            cancel: jest.fn(() => animation.oncancel?.()),
            onfinish: null,
            oncancel: null,
            finish: () => act(() => animation.onfinish?.()),
            cancelFromOutside: () => act(() => animation.oncancel?.()),
        };
        animations.push(animation);
        return animation as unknown as Animation;
    });
});

afterEach(() => {
    HTMLElement.prototype.animate = originalAnimate;
    window.matchMedia = originalMatchMedia;
});

describe('usePresence', () => {
    it('stays mounted when shown again mid-exit, though the exit it cancels reports a cancel', () => {
        const { rerender } = render(<Banner shown options={{ exit: EXIT }} />);
        rerender(<Banner shown={false} options={{ exit: EXIT }} />);
        rerender(<Banner shown options={{ exit: EXIT }} />);
        expect(animations[0].cancel).toHaveBeenCalled();
        expect(banner()).toBeInTheDocument();
        expect(banner()).toHaveAttribute('data-exiting', 'false');
    });

    it('stays mounted when its exit animation is cancelled from outside, so a test can hold a frame', () => {
        const { rerender } = render(<Banner shown options={{ exit: EXIT }} />);
        rerender(<Banner shown={false} options={{ exit: EXIT }} />);
        animations[0].cancelFromOutside();
        expect(banner()).toBeInTheDocument();
        expect(banner()).toHaveAttribute('data-exiting', 'true');
    });

    it('keeps the element mounted until its exit animation finishes', () => {
        const { rerender } = render(<Banner shown options={{ exit: EXIT }} />);
        rerender(<Banner shown={false} options={{ exit: EXIT }} />);

        expect(banner()).toBeInTheDocument();
        expect(banner()).toHaveAttribute('data-exiting', 'true');
        expect(animations).toHaveLength(1);
        expect(animations[0].keyframes).toBe(EXIT);
        expect(animations[0].options).toEqual({
            duration: MOTION_DURATION_MS.base,
            easing: MOTION_EASING.standard,
            fill: 'forwards',
        });

        animations[0].finish();
        expect(banner()).not.toBeInTheDocument();
    });

    it('unmounts at once and animates nothing when the reader asked for less motion', () => {
        window.matchMedia = jest.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
        const { rerender } = render(<Banner shown={false} options={{ enter: ENTER, exit: EXIT }} />);
        rerender(<Banner shown options={{ enter: ENTER, exit: EXIT }} />);
        expect(banner()).toBeInTheDocument();

        rerender(<Banner shown={false} options={{ enter: ENTER, exit: EXIT }} />);
        expect(banner()).not.toBeInTheDocument();
        expect(HTMLElement.prototype.animate).not.toHaveBeenCalled();
    });

    it('unmounts at once when there is no exit animation', () => {
        const { rerender } = render(<Banner shown />);
        rerender(<Banner shown={false} />);
        expect(banner()).not.toBeInTheDocument();
    });

    it('plays the enter animation when it appears, but not on the first render', () => {
        const { rerender } = render(<Banner shown options={{ enter: ENTER }} />);
        expect(animations).toHaveLength(0);

        rerender(<Banner shown={false} options={{ enter: ENTER }} />);
        rerender(<Banner shown options={{ enter: ENTER, duration: MOTION_DURATION_MS.slow }} />);
        expect(animations).toHaveLength(1);
        expect(animations[0].keyframes).toBe(ENTER);
        expect(animations[0].options).toEqual({ duration: MOTION_DURATION_MS.slow, easing: MOTION_EASING.standard });
    });

    it('plays the enter animation on the first render when asked to appear', () => {
        render(<Banner shown options={{ enter: ENTER, appear: true }} />);
        expect(animations).toHaveLength(1);
    });

    it('plays the appear animation under StrictMode', () => {
        render(
            <StrictMode>
                <Banner shown options={{ enter: ENTER, appear: true }} />
            </StrictMode>
        );
        const live = animations.filter(animation => animation.cancel.mock.calls.length === 0);
        expect(live).toHaveLength(1);
        expect(live[0].keyframes).toBe(ENTER);
    });

    it('drops the held exit frame when the element is shown again', () => {
        const Kept = ({ shown }: { shown: boolean }) => {
            const { mounted, ref } = usePresence<HTMLDivElement>(shown, { exit: EXIT });
            return <div ref={ref} data-testid="banner" hidden={!mounted} />;
        };
        const { rerender } = render(<Kept shown />);
        rerender(<Kept shown={false} />);
        animations[0].finish();
        expect(banner()).not.toBeVisible();

        rerender(<Kept shown />);
        expect(animations[0].cancel).toHaveBeenCalled();
        expect(banner()).toBeVisible();
    });

    it('builds keyframes from the element when given a function', () => {
        const exit = jest.fn((element: HTMLElement) => [{ height: `${element.dataset['testid']}` }, { height: '0px' }]);
        const { rerender } = render(<Banner shown options={{ exit }} />);
        rerender(<Banner shown={false} options={{ exit }} />);
        expect(exit).toHaveBeenCalledWith(banner());
        expect(animations[0].keyframes).toEqual([{ height: 'banner' }, { height: '0px' }]);
    });

    it('stays mounted and drops the exit when shown again mid-exit', () => {
        const { rerender } = render(<Banner shown options={{ exit: EXIT }} />);
        rerender(<Banner shown={false} options={{ exit: EXIT }} />);
        const exit = animations[0];

        rerender(<Banner shown options={{ exit: EXIT }} />);
        expect(exit.cancel).toHaveBeenCalled();
        exit.finish();
        expect(banner()).toBeInTheDocument();
        expect(banner()).toHaveAttribute('data-exiting', 'false');
    });

    it('cancels a running animation on unmount', () => {
        const { rerender, unmount } = render(<Banner shown options={{ exit: EXIT }} />);
        rerender(<Banner shown={false} options={{ exit: EXIT }} />);
        unmount();
        expect(animations[0].cancel).toHaveBeenCalled();
    });
});
