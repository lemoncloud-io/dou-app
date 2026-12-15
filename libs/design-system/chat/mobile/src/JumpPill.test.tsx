import { act, fireEvent, render, screen } from '@testing-library/react';

import { MOTION_DURATION_MS, MOTION_EASING } from '@chatic/design-system-patterns-mobile';

import { JumpPill } from './JumpPill';

interface FakeAnimation {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    cancel: jest.Mock;
    onfinish: (() => void) | null;
}

const animations: FakeAnimation[] = [];
const originalAnimate = HTMLElement.prototype.animate;
const originalMatchMedia = window.matchMedia;
let reduced = false;

beforeEach(() => {
    animations.length = 0;
    reduced = false;
    window.matchMedia = jest.fn(() => ({ matches: reduced })) as unknown as typeof window.matchMedia;
    HTMLElement.prototype.animate = jest.fn(function (keyframes, options) {
        const animation: FakeAnimation = {
            keyframes: keyframes as Keyframe[],
            options: options as KeyframeAnimationOptions,
            cancel: jest.fn(),
            onfinish: null,
        };
        animations.push(animation);
        return animation as unknown as Animation;
    });
});

afterEach(() => {
    HTMLElement.prototype.animate = originalAnimate;
    window.matchMedia = originalMatchMedia;
});

describe('JumpPill', () => {
    it('fires onClick', () => {
        const onClick = jest.fn();
        render(<JumpPill variant="mention" label="Mentions 2" onClick={onClick} />);

        fireEvent.click(screen.getByRole('button', { name: 'Mentions 2' }));
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('points up with an @ for mentions and down without one for the latest messages', () => {
        const { container, rerender } = render(<JumpPill variant="mention" label="Mentions 2" onClick={jest.fn()} />);
        expect(container.querySelectorAll('svg')).toHaveLength(2);
        expect(screen.getByRole('button')).toHaveClass('text-point-orange');

        rerender(<JumpPill variant="latest" label="Latest 25" onClick={jest.fn()} />);
        const glyphs = container.querySelectorAll('svg');
        expect(glyphs).toHaveLength(1);
        expect(glyphs[0]).toHaveClass('rotate-180');
        expect(screen.getByRole('button')).toHaveClass('bg-chip-ink');
    });

    it('rises in when it mounts', () => {
        render(<JumpPill variant="latest" label="Latest 3" onClick={jest.fn()} />);

        expect(animations).toHaveLength(1);
        expect(animations[0].keyframes[0]).toMatchObject({ opacity: 0 });
        expect(animations[0].options).toEqual({ duration: MOTION_DURATION_MS.base, easing: MOTION_EASING.emphasized });
    });

    it('keeps its last label while it fades out, then leaves', () => {
        const onClick = jest.fn();
        const { rerender } = render(<JumpPill variant="latest" label="Latest 3" onClick={onClick} />);
        rerender(<JumpPill shown={false} variant="mention" label="" onClick={jest.fn()} />);

        const pill = screen.getByText('Latest 3').closest('button') as HTMLElement;
        expect(pill).toHaveAttribute('aria-hidden', 'true');
        expect(animations).toHaveLength(2);
        expect(animations[1].options).toMatchObject({ fill: 'forwards' });

        act(() => animations[1].onfinish?.());

        expect(screen.queryByText('Latest 3')).not.toBeInTheDocument();
    });

    it('appears and leaves with no animation under reduced motion', () => {
        reduced = true;
        const { rerender } = render(<JumpPill variant="latest" label="Latest 3" onClick={jest.fn()} />);
        rerender(<JumpPill shown={false} variant="latest" label="Latest 3" onClick={jest.fn()} />);

        expect(screen.queryByText('Latest 3')).not.toBeInTheDocument();
        expect(animations).toHaveLength(0);
    });
});
