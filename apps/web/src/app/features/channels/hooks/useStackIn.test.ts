import { renderHook } from '@testing-library/react';

import { MOTION_DURATION_MS, MOTION_EASING } from '@chatic/design-system-patterns-mobile';

import { useNewestRowHeight } from './useNewestRowHeight';
import { useStackIn } from './useStackIn';

type FakeAnimation = { cancel: jest.Mock; onfinish: (() => void) | null; oncancel: (() => void) | null };
type Keyframe = Record<string, string | number>;

const setup = (reducedMotion = false) => {
    const parent = document.createElement('div');
    parent.style.rowGap = '12px';
    const row = document.createElement('div');
    const content = document.createElement('div');
    row.appendChild(content);
    parent.appendChild(row);
    const animation: FakeAnimation = {
        cancel: jest.fn(() => animation.oncancel?.()),
        onfinish: null,
        oncancel: null,
    };
    const animate = jest.fn((_keyframes: Keyframe[], _options?: KeyframeAnimationOptions) => animation);
    row.animate = animate as unknown as HTMLElement['animate'];
    window.matchMedia = jest.fn(() => ({ matches: reducedMotion }) as MediaQueryList);
    return {
        row,
        content,
        animate,
        animation,
        rowRef: { current: row },
        contentRef: { current: content },
    };
};

describe('useStackIn', () => {
    it('opens a track that follows the content and pulls in the gap above it', () => {
        const { row, content, animate, rowRef, contentRef } = setup();

        renderHook(() => useStackIn(rowRef, contentRef, true));

        expect(animate).toHaveBeenCalledWith(
            [
                { gridTemplateRows: '0fr', marginTop: '-12px', opacity: 0 },
                { gridTemplateRows: '1fr', marginTop: '0px', opacity: 1 },
            ],
            { duration: MOTION_DURATION_MS.base, easing: MOTION_EASING.emphasized }
        );
        expect(row.style.display).toBe('grid');
        expect(row.style.gridTemplateColumns).toBe('minmax(0, 1fr)');
        expect(content.style.clipPath).toBe('inset(-100vh -100vw 0)');
        expect(content.style.overflow).toBe('');
        expect(content.style.minHeight).toBe('0');
    });

    it('keys no frame to a height, so the row tracks content that grows or shrinks mid-flight', () => {
        const { animate, rowRef, contentRef } = setup();

        renderHook(() => useStackIn(rowRef, contentRef, true));

        const keyframes = animate.mock.calls[0][0];
        for (const frame of keyframes) {
            expect(frame).not.toHaveProperty('height');
            expect(frame).not.toHaveProperty('maxHeight');
        }
        expect(keyframes[keyframes.length - 1].gridTemplateRows).toBe('1fr');
    });

    it('releases the grid and the clip once the animation finishes', () => {
        const { row, content, animation, rowRef, contentRef } = setup();

        renderHook(() => useStackIn(rowRef, contentRef, true));
        animation.onfinish?.();

        expect(row.style.display).toBe('');
        expect(row.style.gridTemplateColumns).toBe('');
        expect(content.style.clipPath).toBe('');
        expect(content.style.minHeight).toBe('');
    });

    it('does not animate a row that was not entering at mount, even if it turns pending later', () => {
        const { animate, rowRef, contentRef } = setup();

        const { rerender } = renderHook(({ enabled }) => useStackIn(rowRef, contentRef, enabled), {
            initialProps: { enabled: false },
        });
        rerender({ enabled: true });

        expect(animate).not.toHaveBeenCalled();
    });

    it('skips the animation under reduced motion', () => {
        const { animate, rowRef, contentRef } = setup(true);

        renderHook(() => useStackIn(rowRef, contentRef, true));

        expect(animate).not.toHaveBeenCalled();
    });

    it('skips the animation while the page is hidden', () => {
        const { animate, rowRef, contentRef } = setup();
        const visibility = jest.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');

        renderHook(() => useStackIn(rowRef, contentRef, true));

        expect(animate).not.toHaveBeenCalled();
        visibility.mockRestore();
    });

    it('cancels the animation and releases the clip on unmount', () => {
        const { row, content, animation, rowRef, contentRef } = setup();

        const { unmount } = renderHook(() => useStackIn(rowRef, contentRef, true));
        unmount();

        expect(animation.cancel).toHaveBeenCalled();
        expect(row.style.display).toBe('');
        expect(content.style.clipPath).toBe('');
    });
});

describe('useStackIn after a row that gave up its meta line', () => {
    it('starts as tall as what the row above lost, so the feed never drops first', () => {
        const { row, animate, rowRef, contentRef } = setup();
        const previous = document.createElement('div');
        let height = 80;
        Object.defineProperty(previous, 'offsetHeight', { get: () => height });
        row.after(previous);
        renderHook(() => useNewestRowHeight({ current: previous }, true));
        height = 58;

        renderHook(() => useStackIn(rowRef, contentRef, true));

        expect(animate.mock.calls[0][0][0]['marginTop']).toBe('10px');
    });
});
