import { render, screen } from '@testing-library/react';

import { BrandWordmark } from './BrandWordmark';

describe('BrandWordmark', () => {
    it('draws one glyph in the theme glyph colour, so every theme recolours it', () => {
        const { container } = render(<BrandWordmark />);
        const root = container.firstElementChild as HTMLElement;

        expect(container.querySelectorAll('svg')).toHaveLength(1);
        expect(container.querySelector('img')).toBeNull();
        expect(root.className).toContain('text-brand-glyph');
    });

    it('names the wrapper and hides the drawing', () => {
        const { container } = render(<BrandWordmark />);

        expect(screen.getByRole('img', { name: 'DoU' })).toBeInTheDocument();
        expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('goes silent when a parent already names the brand', () => {
        const { container } = render(<BrandWordmark decorative />);
        const root = container.firstElementChild as HTMLElement;

        expect(root.getAttribute('aria-hidden')).toBe('true');
        expect(root.getAttribute('role')).toBeNull();
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
    });

    it('sizes by height and lets the width follow the artwork', () => {
        const { container } = render(<BrandWordmark height={32} />);
        const root = container.firstElementChild as HTMLElement;
        const svg = container.querySelector('svg') as SVGSVGElement;

        expect(root.style.height).toBe('32px');
        expect(svg.getAttribute('height')).toBe('32');
        expect(Number(svg.getAttribute('width'))).toBeCloseTo(86.9, 1);
    });
});
