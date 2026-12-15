import { render } from '@testing-library/react';
import { useRef } from 'react';

import { MOTION_DURATION_MS, MOTION_EASING } from '@chatic/design-system-patterns-mobile';

import { useStatusFade } from './useStatusFade';

const Status = ({ status, gate }: { status: string; gate?: { current: boolean } }) => {
    const ref = useRef<HTMLSpanElement>(null);
    useStatusFade(ref, status, gate);
    return <span ref={ref}>{status}</span>;
};

const setup = (reducedMotion = false) => {
    window.matchMedia = jest.fn(() => ({ matches: reducedMotion }) as MediaQueryList);
    const animate = jest.fn(() => ({ cancel: jest.fn() }));
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    return animate;
};

describe('useStatusFade', () => {
    it('fades the status in with opacity only when it changes after the first draw', () => {
        const animate = setup();
        const { rerender } = render(<Status status="pending" />);
        expect(animate).not.toHaveBeenCalled();

        rerender(<Status status="sent" />);
        expect(animate).toHaveBeenCalledTimes(1);
        expect(animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], {
            duration: MOTION_DURATION_MS.fast,
            easing: MOTION_EASING.standard,
        });

        rerender(<Status status="sent" />);
        expect(animate).toHaveBeenCalledTimes(1);
    });

    it('does not animate under reduced motion', () => {
        const animate = setup(true);
        const { rerender } = render(<Status status="pending" />);
        rerender(<Status status="failed" />);
        expect(animate).not.toHaveBeenCalled();
    });

    it('does not animate while the room is not live', () => {
        const animate = setup();
        const gate = { current: false };
        const { rerender } = render(<Status status="pending" gate={gate} />);
        rerender(<Status status="sent" gate={gate} />);
        expect(animate).not.toHaveBeenCalled();
    });
});
