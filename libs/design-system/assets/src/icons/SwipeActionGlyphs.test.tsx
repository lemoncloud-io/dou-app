import { render } from '@testing-library/react';

import {
    IconSwipeBell,
    IconSwipeBellOff,
    IconSwipeDelete,
    IconSwipeLeave,
    IconSwipePin,
    IconSwipeUnpin,
} from './SwipeActionGlyphs';

describe.each([
    ['IconSwipePin', IconSwipePin, false],
    ['IconSwipeUnpin', IconSwipeUnpin, true],
    ['IconSwipeBell', IconSwipeBell, false],
    ['IconSwipeBellOff', IconSwipeBellOff, true],
    ['IconSwipeLeave', IconSwipeLeave, false],
    ['IconSwipeDelete', IconSwipeDelete, false],
] as const)('%s', (_name, Icon, slashed) => {
    it('renders a 24 grid at 20px by default and is hidden from assistive tech', () => {
        const { container } = render(<Icon />);
        const svg = container.querySelector('svg') as SVGSVGElement;

        expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
        expect(svg.getAttribute('width')).toBe('20');
        expect(svg.getAttribute('aria-hidden')).toBe('true');
    });

    it('draws in currentColor with one tinted fill behind the outline', () => {
        const { container } = render(<Icon size={32} className="text-destructive" />);
        const tints = container.querySelectorAll('[data-glyph-tint]');

        expect(tints).toHaveLength(1);
        expect(tints[0].getAttribute('fill')).toBe('currentColor');
        expect(container.querySelector('g')?.getAttribute('stroke')).toBe('currentColor');
        expect(container.querySelector('svg')?.getAttribute('width')).toBe('32');
        expect(container.querySelector('svg')?.getAttribute('class')).toContain('text-destructive');
    });

    it(slashed ? 'cuts a gap around its slash' : 'has no slash', () => {
        const { container } = render(<Icon />);
        const mask = container.querySelector('mask');

        expect(container.querySelector('[data-glyph-slash]') !== null).toBe(slashed);
        expect(mask !== null).toBe(slashed);
        if (mask) expect(container.querySelector('g')?.getAttribute('mask')).toBe(`url(#${mask.id})`);
    });
});

it('gives each slashed glyph on a page its own mask', () => {
    const { container } = render(
        <>
            <IconSwipeUnpin />
            <IconSwipeBellOff />
        </>
    );
    const ids = Array.from(container.querySelectorAll('mask')).map(mask => mask.id);

    expect(new Set(ids).size).toBe(2);
});
