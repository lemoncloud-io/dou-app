import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { cn } from '@chatic/design-system-primitives';

import { MOTION_DURATION_MS, MOTION_EASING } from './tokens';

const tokensRoot = join(__dirname, '..', '..', '..', '..', 'tokens');
const load = createRequire(__filename);
const shared = load(join(tokensRoot, 'src', 'tailwind.cjs'));
const mobile = load(join(tokensRoot, 'mobile', 'src', 'tailwind.cjs'));
const css = readFileSync(join(tokensRoot, 'src', 'motion.css'), 'utf8');
const mobileEntry = readFileSync(join(tokensRoot, 'mobile', 'src', 'tokens.css'), 'utf8');

const cssValue = (name: string): string | undefined => new RegExp(`--${name}:\\s*([^;]+);`).exec(css)?.[1].trim();

describe('motion tokens', () => {
    it('match the Tailwind preset the apps build their classes from', () => {
        expect(MOTION_DURATION_MS).toEqual(shared.motionDurationMs);
        expect(MOTION_EASING).toEqual(shared.motionEasing);
    });

    it('match the CSS custom properties', () => {
        for (const [name, ms] of Object.entries(MOTION_DURATION_MS)) {
            expect(cssValue(`motion-duration-${name}`)).toBe(`${ms}ms`);
        }
        for (const [name, easing] of Object.entries(MOTION_EASING)) {
            expect(cssValue(`motion-ease-${name}`)).toBe(easing);
        }
        expect(css.match(/--motion-/g)).toHaveLength(
            Object.keys(MOTION_DURATION_MS).length + Object.keys(MOTION_EASING).length
        );
    });

    it('turn every token into a Tailwind key that reads its custom property', () => {
        expect(mobile.motion).toBe(shared.motion);
        expect(shared.motion.transitionDuration).toEqual({
            fast: 'var(--motion-duration-fast)',
            base: 'var(--motion-duration-base)',
            slow: 'var(--motion-duration-slow)',
        });
        expect(shared.motion.transitionTimingFunction).toEqual({
            standard: 'var(--motion-ease-standard)',
            emphasized: 'var(--motion-ease-emphasized)',
            spring: 'var(--motion-ease-spring)',
            sheet: 'var(--motion-ease-sheet)',
        });
    });

    it('merge with the built-in duration and easing classes', () => {
        expect(cn('duration-300', 'duration-base')).toBe('duration-base');
        expect(cn('duration-slow', 'duration-300')).toBe('duration-300');
        expect(cn('ease-out', 'ease-sheet')).toBe('ease-sheet');
        expect(cn('ease-spring', 'ease-in')).toBe('ease-in');
    });

    it('are part of the mobile token entry', () => {
        expect(mobileEntry).toContain("@import '../../src/motion.css';");
    });
});
