import { render } from '@testing-library/react';
import * as React from 'react';
import { StrictMode } from 'react';

import { MOTION_DURATION_MS, MOTION_EASING } from './tokens';
import { FLIP_KEY_ATTRIBUTE, useFlipList, type FlipListOptions } from './useFlipList';

const ROW_PX = 40;

interface FakeAnimation {
    key: string | null;
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
    cancel: jest.Mock;
}

const animations: FakeAnimation[] = [];
const heights: Record<string, number> = {};

const rowHeight = (row: Element): number => heights[row.getAttribute(FLIP_KEY_ATTRIBUTE) ?? ''] ?? ROW_PX;
const originalAnimate = HTMLElement.prototype.animate;
const originalRect = HTMLElement.prototype.getBoundingClientRect;
const originalMatchMedia = window.matchMedia;

const rect = (top: number, height: number): DOMRect =>
    ({ x: 0, y: top, top, left: 0, width: 320, height, right: 320, bottom: top + height }) as DOMRect;

const List = ({ keys, options }: { keys: string[]; options?: FlipListOptions }) => {
    const ref = React.useRef<HTMLUListElement>(null);
    useFlipList(ref, keys, options);
    return (
        <ul ref={ref}>
            {keys.map(key => (
                <li key={key} {...{ [FLIP_KEY_ATTRIBUTE]: key }}>
                    {key}
                </li>
            ))}
        </ul>
    );
};

const letters = (count: number) => Array.from({ length: count }, (_, index) => String.fromCharCode(65 + index));

const moved = () => Object.fromEntries(animations.map(animation => [animation.key, animation.keyframes[0].transform]));

beforeEach(() => {
    animations.length = 0;
    for (const key of Object.keys(heights)) delete heights[key];
    window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
        const siblings = Array.from(this.parentElement?.children ?? []);
        if (this.hasAttribute(FLIP_KEY_ATTRIBUTE)) {
            const above = siblings.slice(0, siblings.indexOf(this));
            return rect(
                above.reduce((sum, row) => sum + rowHeight(row), 0),
                rowHeight(this)
            );
        }
        return rect(
            0,
            Array.from(this.children).reduce((sum, row) => sum + rowHeight(row), 0)
        );
    };
    HTMLElement.prototype.animate = jest.fn(function (this: HTMLElement, keyframes, options) {
        const animation: FakeAnimation = {
            key: this.getAttribute(FLIP_KEY_ATTRIBUTE),
            keyframes: keyframes as Keyframe[],
            options: options as KeyframeAnimationOptions,
            cancel: jest.fn(),
        };
        animations.push(animation);
        return animation as unknown as Animation;
    });
});

afterEach(() => {
    HTMLElement.prototype.animate = originalAnimate;
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    window.matchMedia = originalMatchMedia;
    jest.restoreAllMocks();
});

describe('useFlipList', () => {
    it('animates nothing on the first render', () => {
        render(<List keys={['A', 'B', 'C']} />);
        expect(animations).toHaveLength(0);
    });

    it('starts every moved row at the inverse of its position change', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} />);
        rerender(<List keys={['C', 'A', 'B']} />);

        expect(moved()).toEqual({
            C: `translate(0px, ${2 * ROW_PX}px)`,
            A: `translate(0px, ${-ROW_PX}px)`,
            B: `translate(0px, ${-ROW_PX}px)`,
        });
        for (const animation of animations) {
            expect(animation.keyframes[1]).toEqual({ transform: 'none' });
            expect(animation.options).toEqual({
                duration: MOTION_DURATION_MS.slow,
                easing: MOTION_EASING.emphasized,
            });
        }
    });

    it('leaves rows that did not move alone', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} />);
        rerender(<List keys={['B', 'A', 'C']} />);
        expect(Object.keys(moved()).sort()).toEqual(['A', 'B']);
    });

    it('animates nothing when the reader asked for less motion', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} />);
        window.matchMedia = jest.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
        rerender(<List keys={['C', 'A', 'B']} />);
        expect(HTMLElement.prototype.animate).not.toHaveBeenCalled();
    });

    it('animates nothing while the page is hidden', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} />);
        jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        rerender(<List keys={['C', 'A', 'B']} />);
        expect(animations).toHaveLength(0);
    });

    it('animates nothing when the list has no box on screen', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} />);
        const rowRect = HTMLElement.prototype.getBoundingClientRect;
        HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
            return this.tagName === 'UL'
                ? ({ x: 0, y: 100, top: 100, left: 0, width: 0, height: 0, right: 0, bottom: 100 } as DOMRect)
                : rowRect.call(this);
        };
        rerender(<List keys={['C', 'A', 'B']} />);
        expect(animations).toHaveLength(0);
    });

    it('animates nothing when turned off', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} options={{ enabled: false }} />);
        rerender(<List keys={['C', 'A', 'B']} options={{ enabled: false }} />);
        expect(animations).toHaveLength(0);
    });

    it('lays out at once when more than ten rows change place together', () => {
        const keys = letters(12);
        const { rerender } = render(<List keys={keys} />);
        rerender(<List keys={[...keys].reverse()} />);
        expect(animations).toHaveLength(0);
    });

    it('still animates when exactly ten rows change place', () => {
        const keys = letters(12);
        const { rerender } = render(<List keys={keys} />);
        rerender(<List keys={[...keys.slice(0, 11).reverse(), keys[11]]} />);
        expect(animations.length).toBeGreaterThan(0);
    });

    it('does not read a scroll of the list itself as movement', () => {
        const { container, rerender } = render(<List keys={['A', 'B', 'C']} />);
        const list = container.querySelector('ul') as HTMLUListElement;
        const rowRect = HTMLElement.prototype.getBoundingClientRect;
        Object.defineProperty(list, 'scrollTop', { configurable: true, value: 30 });
        HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
            const box = rowRect.call(this);
            return this.tagName === 'UL' ? box : rect(box.top - 30, box.height);
        };
        rerender(<List keys={['C', 'A', 'B']} />);
        expect(moved()).toEqual({
            C: `translate(0px, ${2 * ROW_PX}px)`,
            A: `translate(0px, ${-ROW_PX}px)`,
            B: `translate(0px, ${-ROW_PX}px)`,
        });
    });

    it('animates nothing extra under StrictMode', () => {
        const { rerender } = render(
            <StrictMode>
                <List keys={['A', 'B', 'C']} />
            </StrictMode>
        );
        expect(animations).toHaveLength(0);
        rerender(
            <StrictMode>
                <List keys={['C', 'A', 'B']} />
            </StrictMode>
        );
        expect(Object.keys(moved()).sort()).toEqual(['A', 'B', 'C']);
    });

    it('counts the rows that changed place, not the rows they pushed along', () => {
        const keys = letters(12);
        const { rerender } = render(<List keys={keys} />);
        rerender(<List keys={[keys[11], ...keys.slice(0, 11)]} />);
        expect(animations).toHaveLength(12);
    });

    it('counts added and removed rows as changes', () => {
        const keys = letters(6);
        const { rerender } = render(<List keys={keys} />);
        rerender(<List keys={[...keys.map(key => `${key}2`), keys[0]]} />);
        expect(animations).toHaveLength(0);
    });

    it('starts an interrupted row from where it is drawn', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} />);
        rerender(<List keys={['C', 'A', 'B']} />);
        const first = animations.find(animation => animation.key === 'C') as FakeAnimation;
        const restRect = HTMLElement.prototype.getBoundingClientRect;
        HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
            const box = restRect.call(this);
            const drawn = this.getAttribute(FLIP_KEY_ATTRIBUTE) === 'C' && !first.cancel.mock.calls.length;
            return drawn ? rect(box.top + 30, box.height) : box;
        };
        animations.length = 0;
        rerender(<List keys={['A', 'C', 'B']} />);

        expect(first.cancel).toHaveBeenCalled();
        expect(moved()['C']).toBe(`translate(0px, ${30 - ROW_PX}px)`);
    });

    it('measures where rows are just before the change, not where they were at the last one', () => {
        const { rerender } = render(<List keys={['A', 'B', 'C']} />);
        heights['A'] = 2 * ROW_PX;
        rerender(<List keys={['A', 'C', 'B']} />);

        expect(moved()).toEqual({
            C: `translate(0px, ${ROW_PX}px)`,
            B: `translate(0px, ${-ROW_PX}px)`,
        });
    });

    it("keeps a row's own transform under the glide", () => {
        const { container, rerender } = render(<List keys={['A', 'B']} />);
        (container.querySelector(`[${FLIP_KEY_ATTRIBUTE}="A"]`) as HTMLElement).style.transform = 'scale(0.5)';
        rerender(<List keys={['B', 'A']} />);

        const glide = animations.find(animation => animation.key === 'A') as FakeAnimation;
        expect(glide.keyframes).toEqual([
            { transform: `translate(0px, ${-ROW_PX}px) scale(0.5)` },
            { transform: 'scale(0.5)' },
        ]);
    });

    it('cancels running animations on unmount', () => {
        const { rerender, unmount } = render(<List keys={['A', 'B']} />);
        rerender(<List keys={['B', 'A']} />);
        unmount();
        for (const animation of animations) expect(animation.cancel).toHaveBeenCalled();
    });
});
