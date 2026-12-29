import { render, screen } from '@testing-library/react';

import { ScreenLayout } from './ScreenLayout';

describe('ScreenLayout', () => {
    it('renders header, body and footer slots', () => {
        render(
            <ScreenLayout header={<div>header</div>} footer={<div>footer</div>}>
                <div>body</div>
            </ScreenLayout>
        );

        expect(screen.getByText('header')).toBeInTheDocument();
        expect(screen.getByText('body')).toBeInTheDocument();
        expect(screen.getByText('footer')).toBeInTheDocument();
    });

    it('renders without header/footer', () => {
        render(<ScreenLayout>body</ScreenLayout>);
        expect(screen.getByText('body')).toBeInTheDocument();
    });
});

describe('ScreenLayout bottom clearance', () => {
    it('puts a strip under the footer that clears the bottom inset and the keyboard', () => {
        render(
            <ScreenLayout footer={<button type="button">cta</button>}>
                <div>body</div>
            </ScreenLayout>
        );

        const strip = screen.getByTestId('screen-layout-footer-inset');
        expect(strip.previousElementSibling?.firstElementChild).toBe(screen.getByRole('button', { name: 'cta' }));
        expect(strip.nextElementSibling).toBeNull();
        expect(strip.style.height).toBe('max(var(--safe-bottom, 0px), var(--keyboard-height, 0px))');
    });

    it('ends the scrolled content with the bottom inset when there is no footer', () => {
        const { container } = render(
            <ScreenLayout>
                <div>body</div>
            </ScreenLayout>
        );

        const scrollArea = screen.getByTestId('screen-layout-scroll-area');
        expect(scrollArea).toContainElement(screen.getByText('body'));
        expect(scrollArea.lastElementChild).toHaveClass('pb-safe-bottom');
        expect(scrollArea.nextElementSibling).toBeNull();
        expect(container.querySelectorAll('.pb-safe-bottom')).toHaveLength(1);
        expect(screen.queryByTestId('screen-layout-footer-inset')).not.toBeInTheDocument();
    });

    it('adds no inset to the scrolled content when a footer carries it', () => {
        const { container } = render(
            <ScreenLayout footer={<button type="button">cta</button>}>
                <div>body</div>
            </ScreenLayout>
        );

        expect(container.querySelector('.pb-safe-bottom')).toBeNull();
    });
});

describe('ScreenLayout snackbar lift', () => {
    const lift = () => document.documentElement.style.getPropertyValue('--toast-lift');

    it("lifts the snackbar over the footer's own height, and asks for nothing without one", () => {
        const height = jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(64);
        try {
            const withFooter = render(
                <ScreenLayout footer={<button type="button">cta</button>}>
                    <div>body</div>
                </ScreenLayout>
            );
            expect(lift()).toBe('64px');
            withFooter.unmount();
            expect(lift()).toBe('');

            render(<ScreenLayout>body</ScreenLayout>);
            expect(lift()).toBe('');
        } finally {
            height.mockRestore();
        }
    });
});
