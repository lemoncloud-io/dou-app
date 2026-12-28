import { SLIDE_MS } from '@chatic/design-system-patterns-mobile';

import { artworkEndsAt, guideAnimations } from './guideMotion';
import { PERMISSION_KINDS } from './permissionDecision';

const COUNTS: Record<string, number> = { tile: 6, pick: 2, bar: 12, person: 3 };

it.each(PERMISSION_KINDS)('ends the %s artwork within 1.2 seconds', kind => {
    expect(artworkEndsAt(kind, part => COUNTS[part] ?? 1)).toBeLessThanOrEqual(1_200);
});

it.each(PERMISSION_KINDS)('moves the %s guide by transform and opacity alone', kind => {
    const moved = new Set(guideAnimations(kind).flatMap(({ frames }) => frames.flatMap(frame => Object.keys(frame))));
    ['offset', 'easing'].forEach(key => moved.delete(key));
    expect([...moved].sort()).toEqual(expect.arrayContaining(['transform']));
    expect([...moved].every(key => key === 'transform' || key === 'opacity')).toBe(true);
});

it('leaves the step switch off, after turning it on once the screen has settled', () => {
    const [fill] = guideAnimations('CAMERA').filter(({ part }) => part === 'switch-fill');
    expect(fill.delay).toBeGreaterThan(SLIDE_MS);
    expect(fill.frames[0].opacity).toBe(0);
    expect(fill.frames[fill.frames.length - 1].opacity).toBe(0);
});

it('keeps the camera picture clear until its shutter flashes', () => {
    const [flash] = guideAnimations('CAMERA').filter(({ part }) => part === 'flash');
    expect(flash.frames[0].opacity).toBe(0.9);
    expect(flash.fill).toBe('none');
});
