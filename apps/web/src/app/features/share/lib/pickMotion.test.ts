import { MOTION_DURATION_MS, MOTION_EASING } from '@chatic/design-system-patterns-mobile';

import { enterChip, popCheck, shakeRow } from './pickMotion';

const setReducedMotion = (reduced: boolean) => {
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
        matches: reduced && query.includes('reduce'),
        media: query,
    })) as unknown as typeof window.matchMedia;
};

const element = () => {
    const node = document.createElement('span');
    node.animate = jest.fn();
    return node;
};

describe('pick motion', () => {
    beforeEach(() => setReducedMotion(false));

    it('pops the check from 0.6 with fast · spring', () => {
        const node = element();
        popCheck(node);
        expect(node.animate).toHaveBeenCalledWith([{ transform: 'scale(0.6)' }, { transform: 'scale(1)' }], {
            duration: MOTION_DURATION_MS.fast,
            easing: MOTION_EASING.spring,
        });
    });

    it('shakes a row sideways at fast, moving only transform', () => {
        const node = element();
        shakeRow(node);
        const [frames, options] = (node.animate as jest.Mock).mock.calls[0];
        expect(options).toEqual({ duration: MOTION_DURATION_MS.fast, easing: MOTION_EASING.standard });
        for (const frame of frames) expect(Object.keys(frame)).toEqual(['transform']);
    });

    it('fades instead of scaling, and does not shake, with reduced motion', () => {
        setReducedMotion(true);
        const check = element();
        const row = element();
        const chip = element();

        popCheck(check);
        shakeRow(row);
        enterChip(chip);

        expect(check.animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], expect.anything());
        expect(row.animate).not.toHaveBeenCalled();
        expect(chip.animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
            duration: MOTION_DURATION_MS.fast,
            easing: MOTION_EASING.standard,
        });
    });

    it('does nothing where animation is not available', () => {
        expect(() => popCheck(document.createElement('span'))).not.toThrow();
        expect(() => shakeRow(null)).not.toThrow();
    });
});
