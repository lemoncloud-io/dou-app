import { act, render, screen } from '@testing-library/react';

import {
    SNACKBAR_CEILING,
    SNACKBAR_ERROR_DURATION_MS,
    SNACKBAR_OFFSET,
    TOAST_DURATION_MS,
    SNACKBAR_BAR_GAP_PX,
    SNACKBAR_EDGE_GAP_PX,
    Toaster,
    useToastLift,
} from '@chatic/design-system-primitives/components/ui/toaster';
import { ToastAction } from '@chatic/design-system-primitives/components/ui/toast';
import { toast } from '@chatic/design-system-primitives/components/ui/use-toast';

describe('snackbar (ui-kit Toaster in apps/web)', () => {
    const raise = () => act(() => void toast({ title: 'Place notifications are off.' }));

    afterEach(() => act(() => toast({}).dismiss()));

    it('anchors the region to the bottom, clear of the inset, keyboard and any pinned bar', () => {
        render(<Toaster label="Notifications" closeLabel="Close" />);
        raise();

        const viewport = screen.getByRole('region', { name: 'Notifications' }).querySelector('ol');
        const classes = Array.from(viewport?.classList ?? []);
        expect(classes).toEqual(expect.arrayContaining(['bottom-0', 'top-auto']));
        expect(classes).not.toContain('top-0');
        expect(viewport?.style.getPropertyValue('--snackbar-offset')).toBe(
            `min(${SNACKBAR_OFFSET}, ${SNACKBAR_CEILING})`
        );
        expect(viewport?.style.paddingBottom).toBe('var(--snackbar-offset)');
        expect(SNACKBAR_OFFSET).toContain('var(--safe-bottom, 0px)');
        expect(SNACKBAR_OFFSET).toContain('var(--keyboard-height, 0px)');
        expect(SNACKBAR_OFFSET).toContain('var(--toast-lift, 0px)');
        expect(SNACKBAR_OFFSET).toContain(`var(--toast-lift, 0px) + ${SNACKBAR_BAR_GAP_PX}px`);
        expect(SNACKBAR_OFFSET).toContain(`${SNACKBAR_EDGE_GAP_PX}px`);
    });

    it('stops below the status bar when a lift would push it off the top, by the height of what it shows', () => {
        const observers: Array<() => void> = [];
        const RealResizeObserver = window.ResizeObserver;
        window.ResizeObserver = class {
            constructor(callback: () => void) {
                observers.push(callback);
            }
            observe = jest.fn();
            disconnect = jest.fn();
            unobserve = jest.fn();
        } as unknown as typeof ResizeObserver;
        jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
            return this.tagName === 'LI' ? 58 : 0;
        });

        try {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            const viewport = screen.getByRole('region', { name: 'Notifications' }).querySelector('ol');
            expect(viewport?.style.getPropertyValue('--snackbar-stack')).toBe('0px');
            expect(viewport?.style.getPropertyValue('--snackbar-room')).toBe(`${window.innerHeight}px`);

            raise();
            act(() => observers.forEach(fire => fire()));

            expect(viewport?.style.getPropertyValue('--snackbar-stack')).toBe('58px');
            expect(SNACKBAR_CEILING).toBe(
                'calc(var(--snackbar-room, 100vh) - var(--safe-top, 0px) - 16px - var(--snackbar-stack, 0px))'
            );
        } finally {
            window.ResizeObserver = RealResizeObserver;
            jest.restoreAllMocks();
        }
    });

    it("replaces the primitive's top-slide animations with the snackbar's own", () => {
        render(<Toaster label="Notifications" closeLabel="Close" />);
        raise();

        const item = screen.getByText('Place notifications are off.').closest('li');
        expect(Array.from(item?.classList ?? [])).toEqual(
            expect.arrayContaining([
                'data-[state=open]:animate-snackbar-in',
                'data-[state=closed]:animate-snackbar-out',
                'data-[state=closed]:pointer-events-none',
                'touch-none',
            ])
        );
        expect(item?.className).not.toMatch(/animate-(slide-in-from-top|slide-out-to-top|fade-in|fade-out)\b/);
        expect(Array.from(item?.classList ?? [])).toEqual(
            expect.arrayContaining([
                'motion-reduce:data-[state=open]:animate-none',
                'motion-reduce:data-[state=closed]:animate-none',
            ])
        );
    });

    it('gives an error a close button and leaves the others to their timer', () => {
        render(<Toaster label="Notifications" closeLabel="Close" />);
        act(
            () =>
                void toast({ variant: 'destructive', title: 'Message not sent', description: 'Check your connection.' })
        );

        const item = screen.getByText('Message not sent').closest('li');
        expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
        expect(screen.getByText('Check your connection.').className).toContain('line-clamp-2');
        expect(item?.querySelector('.text-toast-danger')).not.toBeNull();

        act(() => toast({}).dismiss());
        raise();
        expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
        expect(
            screen.getByText('Place notifications are off.').closest('li')?.querySelector('.text-primary')
        ).not.toBeNull();
    });

    it('keeps an error up longer than the default timer unless the caller sets one', () => {
        jest.useFakeTimers();
        try {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            act(() => void toast({ variant: 'destructive', title: 'Message not sent' }));

            act(() => void jest.advanceTimersByTime(TOAST_DURATION_MS + 500));
            expect(screen.getByText('Message not sent').closest('li')?.getAttribute('data-state')).toBe('open');

            act(() => void jest.advanceTimersByTime(SNACKBAR_ERROR_DURATION_MS - TOAST_DURATION_MS));
            expect(screen.queryByText('Message not sent')?.closest('li')?.getAttribute('data-state') ?? 'closed').toBe(
                'closed'
            );
        } finally {
            jest.useRealTimers();
        }
    });

    describe('closes on its timer whatever happens to the window or the pointer', () => {
        const state = (title: string) =>
            screen.queryByText(title)?.closest('li')?.getAttribute('data-state') ?? 'closed';

        beforeEach(() => jest.useFakeTimers());
        afterEach(() => jest.useRealTimers());

        it('after the window loses focus and never gets it back', () => {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            raise();
            expect(state('Place notifications are off.')).toBe('open');

            act(() => void window.dispatchEvent(new Event('blur')));
            act(() => void jest.advanceTimersByTime(TOAST_DURATION_MS + 50));

            expect(state('Place notifications are off.')).toBe('closed');
        });

        it('after a touch that leaves no pointerleave behind', () => {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            raise();

            expect(state('Place notifications are off.')).toBe('open');
            const item = screen.getByText('Place notifications are off.').closest('li') as HTMLElement;
            act(() => void item.dispatchEvent(new Event('pointermove', { bubbles: true })));
            act(() => void jest.advanceTimersByTime(TOAST_DURATION_MS + 50));

            expect(state('Place notifications are off.')).toBe('closed');
        });

        it('restarts the timer when a new snackbar replaces the one on screen', () => {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            raise();
            act(() => void jest.advanceTimersByTime(TOAST_DURATION_MS - 500));
            act(() => void toast({ title: 'Link copied.' }));
            act(() => void jest.advanceTimersByTime(1000));

            expect(state('Link copied.')).toBe('open');

            act(() => void jest.advanceTimersByTime(TOAST_DURATION_MS));
            expect(state('Link copied.')).toBe('closed');
        });

        it("follows a caller's own duration, and stays up for Infinity", () => {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            act(() => void toast({ title: 'Marked as read.', duration: 5000 }));

            act(() => void jest.advanceTimersByTime(TOAST_DURATION_MS + 500));
            expect(state('Marked as read.')).toBe('open');
            act(() => void jest.advanceTimersByTime(5000 - TOAST_DURATION_MS));
            expect(state('Marked as read.')).toBe('closed');

            act(() => void toast({ title: 'Reconnecting.', duration: Infinity }));
            act(() => void jest.advanceTimersByTime(SNACKBAR_ERROR_DURATION_MS * 3));
            expect(state('Reconnecting.')).toBe('open');
        });

        it('keeps a snackbar with an action up as long as an error, so the action can be reached', () => {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            act(
                () =>
                    void toast({
                        title: 'Hidden from this room.',
                        action: <ToastAction altText="Undo">Undo</ToastAction>,
                    })
            );

            act(() => void jest.advanceTimersByTime(TOAST_DURATION_MS + 500));
            expect(state('Hidden from this room.')).toBe('open');
            act(() => void jest.advanceTimersByTime(SNACKBAR_ERROR_DURATION_MS - TOAST_DURATION_MS));
            expect(state('Hidden from this room.')).toBe('closed');
        });

        it('closes at once for a duration of zero', () => {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            act(() => void toast({ title: 'Saved.', duration: 0 }));
            act(() => void jest.advanceTimersByTime(1));

            expect(state('Saved.')).toBe('closed');
        });

        it('leaves no timer behind when the toaster unmounts', () => {
            const view = render(<Toaster label="Notifications" closeLabel="Close" />);
            raise();
            view.unmount();

            expect(jest.getTimerCount()).toBe(0);
        });

        it('hands focus to the region when it closes with focus inside it', () => {
            render(<Toaster label="Notifications" closeLabel="Close" />);
            act(() => void toast({ variant: 'destructive', title: 'Message not sent' }));

            screen.getByRole('button', { name: 'Close' }).focus();
            act(() => void jest.advanceTimersByTime(SNACKBAR_ERROR_DURATION_MS + 50));

            expect(state('Message not sent')).toBe('closed');
            expect(document.activeElement).toBe(
                screen.getByRole('region', { name: 'Notifications' }).querySelector('ol')
            );
        });
    });

    describe('useToastLift', () => {
        const Bar = ({ px }: { px: number | null }) => {
            useToastLift(px);
            return null;
        };
        const lift = () => document.documentElement.style.getPropertyValue('--toast-lift');

        it('publishes the tallest lift among the bars on screen', () => {
            const tabBar = render(<Bar px={80} />);
            const cta = render(<Bar px={120} />);
            expect(lift()).toBe('120px');

            cta.unmount();
            expect(lift()).toBe('80px');

            tabBar.unmount();
            expect(lift()).toBe('');
        });

        it('keeps a bar that is still showing lifted when one opened before it leaves first', () => {
            const tabBar = render(<Bar px={80} />);
            const cta = render(<Bar px={120} />);

            tabBar.unmount();
            expect(lift()).toBe('120px');

            cta.unmount();
            expect(lift()).toBe('');
        });

        it('asks for nothing with null or zero, and follows a bar whose height changes', () => {
            const bar = render(<Bar px={null} />);
            expect(lift()).toBe('');

            bar.rerender(<Bar px={0} />);
            expect(lift()).toBe('');

            bar.rerender(<Bar px={96} />);
            expect(lift()).toBe('96px');

            bar.rerender(<Bar px={140} />);
            expect(lift()).toBe('140px');

            bar.unmount();
            expect(lift()).toBe('');
        });
    });
});
