import { act, render, screen } from '@testing-library/react';

import { COLLAPSE_SLIDE_PX, CollapsePresence } from './CollapsePresence';
import { MOTION_DURATION_MS, MOTION_EASING } from './tokens';

interface FakeAnimation {
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    cancel: jest.Mock;
    onfinish: (() => void) | null;
    finish: () => void;
}

const animations: FakeAnimation[] = [];
const originalAnimate = HTMLElement.prototype.animate;
const originalMatchMedia = window.matchMedia;
let reduced = false;

const Host = ({ show, ready, label = 'Banner' }: { show: boolean; ready?: boolean; label?: string }) => (
    <div style={{ display: 'flex', flexDirection: 'column', rowGap: '18px' }}>
        <CollapsePresence show={show} ready={ready}>
            {show ? <p>{label}</p> : null}
        </CollapsePresence>
        <p>Below</p>
    </div>
);

const banner = () => screen.queryByText(/Banner|Old|New/);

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
            finish: () => act(() => animation.onfinish?.()),
        };
        animations.push(animation);
        return animation as unknown as Animation;
    });
});

afterEach(() => {
    HTMLElement.prototype.animate = originalAnimate;
    window.matchMedia = originalMatchMedia;
});

describe('CollapsePresence', () => {
    it('does not animate a banner already there on the first render', () => {
        render(<Host show />);

        expect(banner()).toBeInTheDocument();
        expect(animations).toHaveLength(0);
    });

    it('does not animate a banner whose data settles after the first render', () => {
        const { rerender } = render(<Host show={false} ready={false} />);
        expect(banner()).not.toBeInTheDocument();

        rerender(<Host show ready />);

        expect(banner()).toBeInTheDocument();
        expect(animations).toHaveLength(0);
    });

    it('slides and fades a banner in when it appears later in the session', () => {
        const { rerender } = render(<Host show={false} />);
        rerender(<Host show />);

        expect(banner()).toBeInTheDocument();
        expect(animations).toHaveLength(1);
        const [from, to] = animations[0].keyframes;
        expect(from).toMatchObject({
            height: '0px',
            opacity: 0,
            transform: `translateY(-${COLLAPSE_SLIDE_PX}px)`,
            marginBottom: '-18px',
        });
        expect(to).toMatchObject({ opacity: 1, transform: 'none', marginBottom: '0px' });
        expect(animations[0].options).toEqual({
            duration: MOTION_DURATION_MS.base,
            easing: MOTION_EASING.emphasized,
        });
    });

    it('keeps the dismissed banner, with its last content, until the collapse finishes', () => {
        const { rerender } = render(<Host show label="Old" />);
        rerender(<Host show={false} />);

        expect(screen.getByText('Old')).toBeInTheDocument();
        const wrapper = screen.getByText('Old').parentElement as HTMLElement;
        expect(wrapper).toHaveAttribute('aria-hidden', 'true');
        expect(wrapper).toHaveAttribute('inert');
        expect(animations).toHaveLength(1);
        expect(animations[0].keyframes[1]).toMatchObject({ height: '0px', opacity: 0, marginBottom: '-18px' });
        expect(animations[0].options).toMatchObject({ fill: 'forwards' });

        animations[0].finish();

        expect(screen.queryByText('Old')).not.toBeInTheDocument();
        expect(screen.getByText('Below')).toBeInTheDocument();
    });

    it('holds the last settled state while the data reloads', () => {
        const { rerender } = render(<Host show />);
        rerender(<Host show={false} ready={false} />);

        expect(banner()).toBeInTheDocument();
        expect(animations).toHaveLength(0);
    });

    it('runs no animation at all under reduced motion', () => {
        reduced = true;
        const { rerender } = render(<Host show={false} />);
        rerender(<Host show />);
        expect(banner()).toBeInTheDocument();

        rerender(<Host show={false} />);

        expect(banner()).not.toBeInTheDocument();
        expect(animations).toHaveLength(0);
    });
});
