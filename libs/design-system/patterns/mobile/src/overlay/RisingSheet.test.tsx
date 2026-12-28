import { createRef } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { WIDE_COLUMN_ATTRIBUTE } from '@chatic/design-system-primitives';

import { RisingSheet, type RisingSheetHandle } from './RisingSheet';

const PANEL_HEIGHT = 700;

const setup = () => {
    const onOpenChange = jest.fn();
    const handleRef = createRef<RisingSheetHandle>();
    const props = { onOpenChange, handleRef, title: 'Pick', closeLabel: 'Close', header: <input aria-label="find" /> };
    const view = render(
        <RisingSheet open {...props}>
            <p>body</p>
        </RisingSheet>
    );
    const panel = screen.getByRole('dialog');
    Object.defineProperty(panel, 'offsetHeight', { configurable: true, value: PANEL_HEIGHT });
    return { onOpenChange, panel, view, scroller: screen.getByTestId('rising-sheet-scroller') };
};

const touch = (target: Element, type: string, y: number, at: number, x = 0) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [{ clientX: x, clientY: y }] });
    Object.defineProperty(event, 'timeStamp', { value: at });
    act(() => {
        target.dispatchEvent(event);
    });
    return event;
};

const drag = (target: Element, distance: number, stepMs: number) => {
    touch(target, 'touchstart', 100, 0);
    touch(target, 'touchmove', 100 + distance / 2, stepMs);
    touch(target, 'touchmove', 100 + distance, stepMs * 2);
    touch(target, 'touchend', 100 + distance, stepMs * 2);
    act(() => jest.runOnlyPendingTimers());
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
    jest.useRealTimers();
    document.documentElement.removeAttribute(WIDE_COLUMN_ATTRIBUTE);
});

describe('RisingSheet', () => {
    it('focuses the panel on opening, not a field in its header', () => {
        const { panel } = setup();
        expect(panel).toHaveFocus();
        expect(panel).toHaveAccessibleName('Pick');
    });

    it('closes from the space above the sheet', () => {
        const { onOpenChange } = setup();
        fireEvent.click(screen.getByTestId('rising-sheet-spacer'));
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('closes on a pull down past the threshold from its top', () => {
        const { onOpenChange } = setup();
        drag(screen.getByText('body'), 300, 1000);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('springs back from a short slow pull', () => {
        const { onOpenChange, panel } = setup();
        drag(screen.getByText('body'), 60, 1000);
        expect(onOpenChange).not.toHaveBeenCalled();
        expect(panel.style.getPropertyValue('--sheet-drag-y')).toBe('0px');
    });

    it('keeps the release of a pull from clicking what it started on', () => {
        setup();
        const body = screen.getByText('body');
        touch(body, 'touchstart', 100, 0);
        touch(body, 'touchmove', 112, 400);
        expect(touch(body, 'touchend', 112, 800).defaultPrevented).toBe(true);
        touch(body, 'touchstart', 100, 900);
        expect(touch(body, 'touchend', 100, 950).defaultPrevented).toBe(false);
    });

    it("lets a tap that wobbles down through, out of the dialog scroll lock's reach", () => {
        setup();
        const body = screen.getByText('body');
        const lock = jest.fn();
        document.addEventListener('touchmove', lock);
        touch(body, 'touchstart', 100, 0);
        expect(touch(body, 'touchmove', 104, 40).defaultPrevented).toBe(false);
        expect(lock).not.toHaveBeenCalled();
        expect(touch(body, 'touchmove', 107, 80).defaultPrevented).toBe(true);
        document.removeEventListener('touchmove', lock);
    });

    it('leaves a pull down on scrolled content to the scroller', () => {
        const { onOpenChange, scroller } = setup();
        scroller.scrollTop = 400;
        touch(screen.getByText('body'), 'touchstart', 100, 0);
        expect(touch(screen.getByText('body'), 'touchmove', 400, 16).defaultPrevented).toBe(false);
        touch(screen.getByText('body'), 'touchend', 400, 16);
        act(() => jest.runOnlyPendingTimers());
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it('closes on a pull down of the header however far the content is scrolled', () => {
        const { onOpenChange, scroller } = setup();
        scroller.scrollTop = 400;
        drag(screen.getByRole('textbox', { name: 'find' }), 300, 1000);
        expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('leaves an upward or sideways first move to the browser', () => {
        setup();
        const body = screen.getByText('body');
        touch(body, 'touchstart', 100, 0);
        expect(touch(body, 'touchmove', 90, 16).defaultPrevented).toBe(false);
        expect(touch(body, 'touchmove', 200, 32).defaultPrevented).toBe(false);
        touch(body, 'touchend', 200, 32);
        touch(body, 'touchstart', 100, 48);
        expect(touch(body, 'touchmove', 102, 64, 30).defaultPrevented).toBe(false);
    });

    it('is a plain panel in a wide column: no space above, no pull', () => {
        document.documentElement.setAttribute(WIDE_COLUMN_ATTRIBUTE, '');
        const matchMedia = window.matchMedia;
        window.matchMedia = jest.fn().mockReturnValue({
            matches: true,
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
        });
        const { onOpenChange } = setup();
        expect(screen.queryByTestId('rising-sheet-spacer')).not.toBeInTheDocument();
        drag(screen.getByText('body'), 300, 1000);
        expect(onOpenChange).not.toHaveBeenCalled();
        window.matchMedia = matchMedia;
    });
});
