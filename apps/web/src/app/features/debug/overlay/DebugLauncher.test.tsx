import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';

import { deviceStore } from '../../../storage';
import {
    clampLauncherOffset,
    DEBUG_LAUNCHER_POSITION_KEY,
    DebugLauncher,
    readLauncherOffset,
} from './DebugLauncher';

const pointer = (type: string, el: Element, x: number, y: number) =>
    fireEvent(
        el,
        Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }), { pointerId: 1 })
    );

describe('DebugLauncher', () => {
    beforeEach(() => {
        deviceStore.remove(DEBUG_LAUNCHER_POSITION_KEY);
        Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 1024 });
        Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 768 });
    });

    it('sits at the top right until it has been moved', () => {
        render(<DebugLauncher onOpen={jest.fn()} />);

        const button = screen.getByRole('button', { name: 'Open debug panel' });
        expect(button).toHaveClass('right-4');
        expect(button.getAttribute('style') ?? '').toBe('');
    });

    it('opens the panel on a plain click', () => {
        const onOpen = jest.fn();
        render(<DebugLauncher onOpen={onOpen} />);

        const button = screen.getByRole('button', { name: 'Open debug panel' });
        pointer('pointerdown', button, 100, 20);
        pointer('pointerup', button, 101, 20);
        fireEvent.click(button);

        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('moves on drag, keeps the spot, and does not open', () => {
        const onOpen = jest.fn();
        render(<DebugLauncher onOpen={onOpen} />);

        const button = screen.getByRole('button', { name: 'Open debug panel' });
        pointer('pointerdown', button, 100, 20);
        pointer('pointermove', button, 100, 220);
        pointer('pointerup', button, 100, 220);
        fireEvent.click(button);

        expect(onOpen).not.toHaveBeenCalled();
        expect(button).not.toHaveClass('right-4');
        expect(readLauncherOffset(deviceStore.get(DEBUG_LAUNCHER_POSITION_KEY))?.top).toBe(200);
    });

    it('opens on the next tap after a touch drag that sent no click', () => {
        const onOpen = jest.fn();
        render(<DebugLauncher onOpen={onOpen} />);

        const button = screen.getByRole('button', { name: 'Open debug panel' });
        pointer('pointerdown', button, 100, 20);
        pointer('pointermove', button, 100, 220);
        pointer('pointerup', button, 100, 220);
        pointer('pointerdown', button, 100, 220);
        pointer('pointerup', button, 100, 220);
        fireEvent.click(button);

        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('starts where it was left', () => {
        deviceStore.set(DEBUG_LAUNCHER_POSITION_KEY, JSON.stringify({ right: 40, top: 300 }));
        render(<DebugLauncher onOpen={jest.fn()} />);

        const button = screen.getByRole('button', { name: 'Open debug panel' });
        expect(button.style.top).toContain('300px');
        expect(button.style.right).toContain('40px');
    });

    it('ignores a stored value that is not a position', () => {
        expect(readLauncherOffset('{"right":"x","top":1}')).toBeNull();
        expect(readLauncherOffset('not json')).toBeNull();
        expect(readLauncherOffset(null)).toBeNull();
    });

    it('keeps the button inside the viewport', () => {
        const size = { width: 80, height: 30 };
        const viewport = { width: 400, height: 800 };

        expect(clampLauncherOffset({ right: -50, top: -10 }, size, viewport)).toEqual({ right: 0, top: 0 });
        expect(clampLauncherOffset({ right: 900, top: 900 }, size, viewport)).toEqual({ right: 320, top: 770 });
        expect(
            clampLauncherOffset({ right: 10, top: 0 }, size, { ...viewport, safeTop: 47, safeBottom: 34 })
        ).toEqual({ right: 10, top: 47 });
        expect(
            clampLauncherOffset({ right: 10, top: 900 }, size, { ...viewport, safeTop: 47, safeBottom: 34 })
        ).toEqual({ right: 10, top: 736 });
    });
});
