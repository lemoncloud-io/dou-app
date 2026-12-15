import { act, render } from '@testing-library/react';
import { useRoomListMotion, ROOM_LIST_SETTLE_MS } from './useRoomListMotion';

const ROW_PX = 72;

interface FakeAnimation {
    key: string | null;
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
}

const animations: FakeAnimation[] = [];
const originalAnimate = HTMLElement.prototype.animate;
const originalRect = HTMLElement.prototype.getBoundingClientRect;
const originalMatchMedia = window.matchMedia;
let reducedMotion = false;
let hidden = false;

const rect = (top: number, height: number): DOMRect =>
    ({ x: 0, y: top, top, left: 0, width: 360, height, right: 360, bottom: top + height }) as DOMRect;

const Rooms = ({ keys, scope = 'place-1' }: { keys: string[]; scope?: string }) => {
    const { listRef, animate } = useRoomListMotion<HTMLDivElement>(keys, scope);
    return (
        <div ref={listRef} data-animate={animate}>
            {keys.map(key => (
                <div key={key} data-flip-key={key}>
                    {key}
                </div>
            ))}
        </div>
    );
};

const rooms = (count: number) => Array.from({ length: count }, (_, index) => `room-${index}`);
const toTop = (keys: string[], key: string) => [key, ...keys.filter(other => other !== key)];
const settle = () => act(() => jest.advanceTimersByTime(ROOM_LIST_SETTLE_MS));

beforeEach(() => {
    jest.useFakeTimers();
    animations.length = 0;
    reducedMotion = false;
    hidden = false;
    jest.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
    window.matchMedia = jest.fn(() => ({ matches: reducedMotion })) as unknown as typeof window.matchMedia;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
        if (this.hasAttribute('data-flip-key')) {
            const index = Array.from(this.parentElement?.children ?? []).indexOf(this);
            return rect(index * ROW_PX, ROW_PX);
        }
        return rect(0, this.children.length * ROW_PX);
    };
    HTMLElement.prototype.animate = jest.fn(function (this: HTMLElement, keyframes, options) {
        animations.push({
            key: this.getAttribute('data-flip-key'),
            keyframes: keyframes as Keyframe[],
            options: options as KeyframeAnimationOptions,
        });
        return { cancel: jest.fn() } as unknown as Animation;
    });
});

afterEach(() => {
    jest.useRealTimers();
    HTMLElement.prototype.animate = originalAnimate;
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    window.matchMedia = originalMatchMedia;
    jest.restoreAllMocks();
});

describe('useRoomListMotion', () => {
    it('slides a room that got a message to the top, the rows above it down one', () => {
        const keys = rooms(5);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        rerender(<Rooms keys={toTop(keys, 'room-3')} />);

        expect(Object.fromEntries(animations.map(a => [a.key, a.keyframes[0].transform]))).toEqual({
            'room-3': `translate(0px, ${3 * ROW_PX}px)`,
            'room-0': `translate(0px, ${-ROW_PX}px)`,
            'room-1': `translate(0px, ${-ROW_PX}px)`,
            'room-2': `translate(0px, ${-ROW_PX}px)`,
        });
        expect(animations[0].options).toEqual({ duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    });

    it('places rows directly while the list is still loading or restoring from cache', () => {
        const keys = rooms(5);
        const { rerender, container } = render(<Rooms keys={keys} />);
        rerender(<Rooms keys={toTop(keys, 'room-4')} />);

        expect(animations).toHaveLength(0);
        expect(container.firstElementChild?.getAttribute('data-animate')).toBe('false');
    });

    it('starts the settle window again when the place changes, and moves again once it ends', () => {
        const keys = rooms(5);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        const next = ['other-0', 'other-1', 'other-2'];
        rerender(<Rooms keys={next} scope="place-2" />);
        rerender(<Rooms keys={toTop(next, 'other-2')} scope="place-2" />);
        expect(animations).toHaveLength(0);

        settle();
        rerender(<Rooms keys={next} scope="place-2" />);
        expect(animations.map(a => a.key)).toContain('other-2');
    });

    it('does not count a quick trip to another place and back as settled', () => {
        const keys = rooms(5);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        rerender(<Rooms keys={['other-0']} scope="place-2" />);
        rerender(<Rooms keys={keys} />);
        rerender(<Rooms keys={toTop(keys, 'room-3')} />);

        expect(animations).toHaveLength(0);
    });

    it('does not glide the late re-sort that follows a tab switch', () => {
        const all = rooms(6);
        const dms = all.slice(0, 3);
        const { rerender } = render(<Rooms keys={dms} />);
        settle();
        rerender(<Rooms keys={all} />);
        rerender(<Rooms keys={[...all].reverse()} />);

        expect(animations).toHaveLength(0);
    });

    it('places rows directly when more than ten rooms move at once', () => {
        const keys = rooms(30);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        rerender(<Rooms keys={[...keys.slice(0, 12).reverse(), ...keys.slice(12)]} />);

        expect(animations).toHaveLength(0);
    });

    it('still animates one room jumping to the top of three hundred', () => {
        const keys = rooms(300);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        rerender(<Rooms keys={toTop(keys, 'room-5')} />);

        expect(animations.map(a => a.key)).toContain('room-5');
    });

    it('places rows directly when the set of rooms changes', () => {
        const keys = rooms(5);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        rerender(<Rooms keys={['room-4', 'room-0', 'room-2']} />);

        expect(animations).toHaveLength(0);
    });

    it('places rows directly while the page is hidden', () => {
        const keys = rooms(5);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        hidden = true;
        rerender(<Rooms keys={toTop(keys, 'room-3')} />);

        expect(animations).toHaveLength(0);
    });

    it('places rows directly under reduced motion', () => {
        const keys = rooms(5);
        const { rerender } = render(<Rooms keys={keys} />);
        settle();
        reducedMotion = true;
        rerender(<Rooms keys={toTop(keys, 'room-3')} />);

        expect(animations).toHaveLength(0);
    });
});
