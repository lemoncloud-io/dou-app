import { fireEvent, render, screen } from '@testing-library/react';

import { FloatingTabBar, type FloatingTabBarItem } from './FloatingTabBar';

const items: FloatingTabBarItem[] = [
    { key: 'chat', label: '채팅', icon: <span>c</span>, activeIcon: <span>C</span>, active: true },
    { key: 'my', label: 'MY', icon: <span>m</span> },
];

const isFaded = (glyph: HTMLElement) => glyph.parentElement?.classList.contains('opacity-0') ?? false;
const labelOf = (tab: HTMLElement) => tab.querySelector('[data-expanded]');

describe('FloatingTabBar', () => {
    it('renders every tab label and fires onSelect with the tapped key', () => {
        const onSelect = jest.fn();
        render(<FloatingTabBar items={items} onSelect={onSelect} />);
        fireEvent.click(screen.getByRole('button', { name: 'MY' }));
        expect(onSelect).toHaveBeenCalledWith('my');
    });

    it('puts an item testId on its tab as data-testid', () => {
        render(<FloatingTabBar items={[{ ...items[1], testId: 'bottom-tab-my' }]} onSelect={jest.fn()} />);

        expect(screen.getByTestId('bottom-tab-my')).toBe(screen.getByRole('button', { name: 'MY' }));
    });

    it('marks the active tab with aria-current and uses its activeIcon', () => {
        render(<FloatingTabBar items={items} onSelect={jest.fn()} />);
        const chat = screen.getByRole('button', { name: '채팅' });
        expect(chat).toHaveAttribute('aria-current', 'page');
        expect(isFaded(screen.getByText('C'))).toBe(false);
        expect(isFaded(screen.getByText('c'))).toBe(true);
        expect(screen.getByRole('button', { name: 'MY' })).not.toHaveAttribute('aria-current');
    });

    it('shows the plain icon when no activeIcon is given, selected or not', () => {
        render(<FloatingTabBar items={[{ ...items[1], active: true }]} onSelect={jest.fn()} />);

        expect(isFaded(screen.getByText('m'))).toBe(false);
    });

    it('shows a badge only when count > 0 and clamps above badgeMax', () => {
        const { rerender } = render(
            <FloatingTabBar
                items={[{ key: 'chat', label: '채팅', icon: <span>c</span>, badge: 0 }]}
                onSelect={jest.fn()}
            />
        );
        expect(screen.queryByText(/\d/)).not.toBeInTheDocument();

        rerender(
            <FloatingTabBar
                items={[{ key: 'chat', label: '채팅', icon: <span>c</span>, badge: 1200 }]}
                onSelect={jest.fn()}
                badgeMax={999}
            />
        );
        expect(screen.getByText('+999')).toBeInTheDocument();
    });

    it('folds the badge into the accessible name so screen readers announce the count', () => {
        render(
            <FloatingTabBar
                items={[{ key: 'chat', label: '채팅', icon: <span>c</span>, badge: 5 }]}
                onSelect={jest.fn()}
            />
        );
        expect(screen.getByRole('button', { name: '채팅, 5' })).toBeInTheDocument();
    });

    it('puts the tab name before a supplied badgeLabel in the accessible name', () => {
        render(
            <FloatingTabBar
                items={[{ key: 'chat', label: '채팅', icon: <span>c</span>, badge: 5, badgeLabel: '5개 안 읽음' }]}
                onSelect={jest.fn()}
            />
        );
        expect(screen.getByRole('button', { name: '채팅, 5개 안 읽음' })).toBeInTheDocument();
    });

    it('unfolds the label on the selected tab only, while every tab keeps it as its accessible name', () => {
        render(<FloatingTabBar items={items} onSelect={jest.fn()} />);

        const chat = screen.getByRole('button', { name: '채팅' });
        const my = screen.getByRole('button', { name: 'MY' });
        expect(labelOf(chat)).toHaveAttribute('data-expanded', 'true');
        expect(labelOf(chat)).toHaveClass('grid-cols-[1fr]');
        expect(labelOf(my)).toHaveAttribute('data-expanded', 'false');
        expect(labelOf(my)).toHaveClass('grid-cols-[0fr]', 'opacity-0');
    });

    it('lets reduced motion turn off every transition it runs', () => {
        render(<FloatingTabBar items={items} onSelect={jest.fn()} />);

        const chat = screen.getByRole('button', { name: '채팅' });
        const animated = [
            chat,
            labelOf(chat),
            screen.getByText('C').parentElement,
            screen.getByText('c').parentElement,
        ];
        animated.forEach(el => expect(el).toHaveClass('motion-reduce:transition-none'));
    });

    it('moves the label and the filled icon when the selection moves', () => {
        const { rerender } = render(<FloatingTabBar items={items} onSelect={jest.fn()} />);

        rerender(
            <FloatingTabBar
                items={[
                    { ...items[0], active: false },
                    { ...items[1], active: true },
                ]}
                onSelect={jest.fn()}
            />
        );

        expect(labelOf(screen.getByRole('button', { name: '채팅' }))).toHaveAttribute('data-expanded', 'false');
        expect(labelOf(screen.getByRole('button', { name: 'MY' }))).toHaveAttribute('data-expanded', 'true');
        expect(isFaded(screen.getByText('c'))).toBe(false);
        expect(isFaded(screen.getByText('C'))).toBe(true);
    });

    it('hangs the badge off the icon on an unselected tab and off the capsule corner on the selected one', () => {
        const badged = (active: boolean): FloatingTabBarItem[] => [
            { key: 'chat', label: '채팅', icon: <span>c</span>, badge: 3, active },
            { key: 'my', label: 'MY', icon: <span>m</span>, active: !active },
        ];
        const { rerender } = render(<FloatingTabBar items={badged(false)} onSelect={jest.fn()} />);
        expect(screen.getByText('3')).toHaveAttribute('data-badge-at', 'icon');

        rerender(<FloatingTabBar items={badged(true)} onSelect={jest.fn()} />);
        const badge = screen.getByText('3');
        expect(badge).toHaveAttribute('data-badge-at', 'capsule');
        expect(badge).toHaveClass('right-0', 'top-0');
        expect(screen.getByRole('button', { name: '채팅, 3' })).toContainElement(badge);
    });

    it('draws a dot on the icon and folds dotLabel into the name when the tab has no count', () => {
        render(
            <FloatingTabBar
                items={[{ key: 'alerts', label: '알림', icon: <span>b</span>, dot: true, dotLabel: 'new' }]}
                onSelect={jest.fn()}
            />
        );

        const tab = screen.getByRole('button', { name: '알림, new' });
        expect(tab.querySelector('[data-dot]')).not.toBeNull();
    });

    it('prefers the count over the dot, and draws neither when both are off', () => {
        const { container, rerender } = render(
            <FloatingTabBar
                items={[{ key: 'alerts', label: '알림', icon: <span>b</span>, dot: true, badge: 2 }]}
                onSelect={jest.fn()}
            />
        );
        expect(screen.getByText('2')).toBeInTheDocument();
        expect(container.querySelector('[data-dot]')).toBeNull();

        rerender(
            <FloatingTabBar items={[{ key: 'alerts', label: '알림', icon: <span>b</span> }]} onSelect={jest.fn()} />
        );
        expect(container.querySelector('[data-dot]')).toBeNull();
        expect(screen.getByRole('button', { name: '알림' })).toBeInTheDocument();
    });

    it('scales a dot and a count in only when they appear while the bar is on screen', () => {
        const bell = (extra: Partial<FloatingTabBarItem>): FloatingTabBarItem[] => [
            { key: 'chat', label: 'Chat', icon: <span>c</span>, badge: 4 },
            { key: 'bell', label: 'Alerts', icon: <span>b</span>, ...extra },
        ];
        const { container, rerender } = render(<FloatingTabBar items={bell({ dot: true })} onSelect={jest.fn()} />);
        const dot = () => container.querySelector('[data-dot]');
        const count = () => screen.getByText('4');
        expect(dot()).not.toHaveClass('animate-in');
        expect(count()).not.toHaveClass('animate-in');

        rerender(<FloatingTabBar items={bell({})} onSelect={jest.fn()} />);
        rerender(<FloatingTabBar items={bell({ dot: true })} onSelect={jest.fn()} />);
        expect(dot()).toHaveClass('animate-in', 'zoom-in-0', 'ease-spring', 'duration-base');
        expect(count()).not.toHaveClass('animate-in');
    });

    it('spreads four tabs across the full width, the unselected ones sharing the room', () => {
        const four: FloatingTabBarItem[] = [
            { key: 'chat', label: 'Chat', icon: <span>c</span> },
            { key: 'apps', label: 'Mini apps', icon: <span>a</span>, active: true },
            { key: 'bell', label: 'Alerts', icon: <span>b</span> },
            { key: 'my', label: 'MY', icon: <span>m</span> },
        ];
        render(<FloatingTabBar items={four} onSelect={jest.fn()} />);

        expect(screen.getByRole('navigation')).toHaveClass('w-full');
        expect(screen.getByRole('button', { name: 'Chat' })).toHaveClass('flex-1', 'min-w-14', 'px-4');
        expect(screen.getByRole('button', { name: 'Mini apps' })).not.toHaveClass('flex-1');
        expect(screen.getByRole('button', { name: 'Mini apps' })).toHaveClass('shrink-0', 'px-6');
    });

    it('keeps three tabs in their hugging 72px slots', () => {
        render(<FloatingTabBar items={items} onSelect={jest.fn()} />);

        expect(screen.getByRole('navigation')).not.toHaveClass('w-full');
        expect(screen.getByRole('button', { name: 'MY' })).not.toHaveClass('flex-1');
    });
});
