import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { SLIDE_MS } from '@chatic/design-system-patterns-mobile';

import type { PermissionGuide } from '../stores/usePermissionStore';
import { PermissionGuideScreen } from './PermissionGuideScreen';

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const animate = jest.fn(() => ({ cancel: jest.fn() }));
let isReduced = false;
const baseGuide: PermissionGuide = { id: 1, kind: 'CAMERA', variant: 'settings', phase: 'open', opensBeneath: false };
const handlers = { onConfirm: jest.fn(), onAlternative: jest.fn(), onClose: jest.fn(), onClosed: jest.fn() };
const show = (guide: Partial<PermissionGuide> = {}, open = true, canOpenSettings = true) => (
    <PermissionGuideScreen
        guide={{ ...baseGuide, ...guide }}
        open={open}
        canOpenSettings={canOpenSettings}
        {...handlers}
    />
);
const entered = () => act(() => jest.advanceTimersByTime(SLIDE_MS * 2));

beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    isReduced = false;
    Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: () => ({ matches: isReduced, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
    });
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: animate });
});
afterEach(() => jest.useRealTimers());

it('names the dialog, and offers Settings with the two steps and the other way', () => {
    render(show({ alternative: { label: 'album' } }));
    entered();

    expect(screen.getByRole('dialog', { name: 'permissions.camera.headline' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'permissions.actions.openSettings' }));
    fireEvent.click(screen.getByRole('button', { name: 'album' }));
    fireEvent.click(screen.getByRole('button', { name: 'common.close' }));

    expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
    expect(handlers.onAlternative).toHaveBeenCalledTimes(1);
    expect(handlers.onClose).toHaveBeenCalledTimes(1);
});

it('takes the back key as closing', () => {
    render(show());
    entered();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(handlers.onClose).toHaveBeenCalledTimes(1);
});

it('keeps an iPhone back swipe from leaving the screen under it, and frees the page once it is gone', () => {
    const { rerender } = render(show());
    entered();
    const swipe = () => {
        const at = (clientX: number) => ({ touches: [{ clientX }], changedTouches: [{ clientX, clientY: 300 }] });
        fireEvent.touchStart(document.body, at(1));
        return fireEvent.touchMove(document.body, at(120));
    };

    expect(swipe()).toBe(false);

    rerender(show({}, false));
    entered();
    expect(screen.queryByTestId('permission-guide')).toBeNull();
    expect(swipe()).toBe(true);
});

it('gives the reason screen one button and no way to skip the question', () => {
    render(show({ kind: 'NOTIFICATIONS', variant: 'reason', alternative: { label: 'later' } }));
    entered();

    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'permissions.actions.continue' })).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('permissions.notifications.firstReason');
});

it('says the permission is on without playing the entrance again, and takes no more taps', () => {
    const { rerender } = render(show());
    entered();
    const played = animate.mock.calls.length;
    expect(played).toBeGreaterThan(0);

    rerender(show({ phase: 'granted' }));

    expect(screen.getByRole('dialog', { name: 'permissions.camera.granted' })).toBeInTheDocument();
    expect(screen.getByTestId('permission-guide-check')).toHaveClass('scale-100');
    expect(animate).toHaveBeenCalledTimes(played);
    expect(screen.getByText('permissions.actions.openSettings').closest('[inert]')).not.toBeNull();
});

it('tells it is gone only once it has slid away', () => {
    const { rerender } = render(show());
    entered();

    rerender(show({}, false));
    expect(handlers.onClosed).not.toHaveBeenCalled();
    entered();

    expect(handlers.onClosed).toHaveBeenCalledTimes(1);
});

it('moves nothing under reduced motion, and still says the permission is on', () => {
    isReduced = true;
    const { rerender } = render(show());
    entered();
    rerender(show({ phase: 'granted' }));

    expect(animate).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'permissions.camera.granted' })).toBeInTheDocument();
});

it('offers no Settings button where the host has no settings to open', () => {
    render(show({}, true, false));
    entered();

    expect(screen.queryByRole('button', { name: 'permissions.actions.openSettings' })).not.toBeInTheDocument();
});

it('is measured below the edge before it slides up', () => {
    const seen: string[] = [];
    const measure = jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.getAttribute('data-testid') === 'permission-guide') seen.push(this.className);
        return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 } as DOMRect;
    });

    render(show());
    entered();
    measure.mockRestore();

    expect(seen[0]).toContain('translate-y-full');
    expect(screen.getByTestId('permission-guide')).toHaveClass('translate-y-0');
});
