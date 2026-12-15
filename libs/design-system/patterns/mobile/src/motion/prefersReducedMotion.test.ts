import { prefersReducedMotion } from './prefersReducedMotion';

describe('prefersReducedMotion', () => {
    const originalMatchMedia = window.matchMedia;
    afterEach(() => {
        window.matchMedia = originalMatchMedia;
    });

    it('reads the reduced-motion media query', () => {
        window.matchMedia = jest.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
        expect(prefersReducedMotion()).toBe(true);
        expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
    });

    it('is false when the query does not match or matchMedia is missing', () => {
        window.matchMedia = jest.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia;
        expect(prefersReducedMotion()).toBe(false);
        window.matchMedia = undefined as unknown as typeof window.matchMedia;
        expect(prefersReducedMotion()).toBe(false);
    });
});
