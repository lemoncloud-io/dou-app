import { render } from '@testing-library/react';

import { IconDouWordmark } from './IconDouWordmark';

describe('IconDouWordmark', () => {
    it('renders an svg that fills with currentColor', () => {
        const { container } = render(<IconDouWordmark />);
        const paths = container.querySelectorAll('svg path');

        expect(paths.length).toBe(3);
        paths.forEach(path => expect(path.getAttribute('fill')).toBe('currentColor'));
    });

    it('sizes height by `size` and keeps the native aspect ratio', () => {
        const { container } = render(<IconDouWordmark size={30} />);
        const svg = container.querySelector('svg') as SVGSVGElement;

        expect(svg.getAttribute('height')).toBe('30');
        expect(Number(svg.getAttribute('width'))).toBeCloseTo(81.5, 1);
    });
});
