import { render } from '@testing-library/react';

import { IconPlaceFace } from './IconPlaceFace';

describe('IconPlaceFace', () => {
    it('is a decorative square that sizes both axes', () => {
        const { container } = render(<IconPlaceFace size={40} className="shrink-0" />);
        const svg = container.querySelector('svg') as SVGSVGElement;

        expect(svg.getAttribute('viewBox')).toBe('0 0 86 86');
        expect(svg.getAttribute('width')).toBe('40');
        expect(svg.getAttribute('height')).toBe('40');
        expect(svg.getAttribute('class')).toBe('shrink-0');
        expect(svg.getAttribute('aria-hidden')).toBe('true');
    });

    it('takes its hue from theme tokens', () => {
        const { container } = render(<IconPlaceFace />);
        const classes = Array.from(container.querySelectorAll('[class^="fill-"]'), node => node.getAttribute('class'));

        expect(Array.from(new Set(classes))).toEqual(['fill-brand-foreground', 'fill-brand']);
    });
});
