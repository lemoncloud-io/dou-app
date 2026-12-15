import { act, render, screen } from '@testing-library/react';

import { ChannelUnreadBadge } from './ChannelUnreadBadge';

interface FakeAnimation {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    finish: () => void;
    playState: string;
}

const animations: FakeAnimation[] = [];
const originalAnimate = HTMLElement.prototype.animate;
const originalGetAnimations = HTMLElement.prototype.getAnimations;
const originalMatchMedia = window.matchMedia;
let reducedMotion = false;

beforeEach(() => {
    animations.length = 0;
    reducedMotion = false;
    window.matchMedia = jest.fn(() => ({ matches: reducedMotion })) as unknown as typeof window.matchMedia;
    HTMLElement.prototype.animate = jest.fn(function (keyframes, options) {
        const animation = {
            onfinish: null as null | (() => void),
            cancel: jest.fn(),
        };
        const fake: FakeAnimation = {
            keyframes: keyframes as Keyframe[],
            options: options as KeyframeAnimationOptions,
            playState: 'running',
            finish: () => {
                fake.playState = 'finished';
                animation.onfinish?.();
            },
        };
        animations.push(fake);
        return animation as unknown as Animation;
    });
    HTMLElement.prototype.getAnimations = jest.fn(
        () => animations.filter(a => a.playState === 'running') as unknown as Animation[]
    );
});

afterEach(() => {
    HTMLElement.prototype.animate = originalAnimate;
    HTMLElement.prototype.getAnimations = originalGetAnimations;
    window.matchMedia = originalMatchMedia;
});

const scales = () => animations.map(a => a.keyframes.map(frame => frame.transform));

describe('ChannelUnreadBadge', () => {
    it('pops in from nothing when the first unread message arrives', () => {
        const { rerender } = render(<ChannelUnreadBadge count={0} animate />);
        rerender(<ChannelUnreadBadge count={1} animate />);

        expect(screen.getByRole('status').textContent).toBe('1');
        expect(scales()).toEqual([['scale(0)', 'scale(1)']]);
        expect(animations[0].keyframes[0].easing).toBe('cubic-bezier(0.34, 1.56, 0.64, 1)');
    });

    it('gives a small spring pop when the count goes up, and none when it goes down', () => {
        const { rerender } = render(<ChannelUnreadBadge count={2} animate />);
        rerender(<ChannelUnreadBadge count={3} animate />);
        animations[0]?.finish();
        rerender(<ChannelUnreadBadge count={1} animate />);

        expect(scales()).toEqual([['scale(1)', 'scale(1.2)', 'scale(1)']]);
        expect(animations[0].options).toEqual({ duration: 220, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
    });

    it('keeps the last count on screen while it shrinks away, then unmounts', () => {
        const { rerender, container } = render(<ChannelUnreadBadge count={4} animate />);
        rerender(<ChannelUnreadBadge count={0} animate />);

        expect(screen.getByRole('status').textContent).toBe('4');
        expect(scales()).toEqual([['scale(1)', 'scale(0)']]);
        act(() => animations[0].finish());
        expect(container.innerHTML).toBe('');
    });

    it('shows and hides at once while the list is not ready to animate', () => {
        const { rerender, container } = render(<ChannelUnreadBadge count={0} animate={false} />);
        rerender(<ChannelUnreadBadge count={5} animate={false} />);
        rerender(<ChannelUnreadBadge count={6} animate={false} />);
        expect(screen.getByRole('status').textContent).toBe('6');
        rerender(<ChannelUnreadBadge count={0} animate={false} />);

        expect(container.innerHTML).toBe('');
        expect(animations).toHaveLength(0);
    });

    it('does not move under reduced motion', () => {
        reducedMotion = true;
        const { rerender, container } = render(<ChannelUnreadBadge count={0} animate />);
        rerender(<ChannelUnreadBadge count={1} animate />);
        rerender(<ChannelUnreadBadge count={2} animate />);
        rerender(<ChannelUnreadBadge count={0} animate />);

        expect(container.innerHTML).toBe('');
        expect(animations).toHaveLength(0);
    });

    it('lets the pop-in finish when a second message lands during it', () => {
        const { rerender } = render(<ChannelUnreadBadge count={0} animate />);
        rerender(<ChannelUnreadBadge count={1} animate />);
        rerender(<ChannelUnreadBadge count={2} animate />);

        expect(screen.getByRole('status').textContent).toBe('2');
        expect(scales()).toEqual([['scale(0)', 'scale(1)']]);
    });

    it('does not pop the badges already there when the list first draws', () => {
        render(<ChannelUnreadBadge count={7} animate />);
        expect(animations).toHaveLength(0);
    });
});
