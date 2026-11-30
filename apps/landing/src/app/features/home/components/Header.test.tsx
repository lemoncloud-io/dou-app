import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import i18n from '../../../../i18n';

const stage = vi.hoisted(() => ({ open: true }));
vi.mock('../../../config/subscriptionServer', () => ({
    get isSubscriptionAccountOpen() {
        return stage.open;
    },
}));
vi.mock('@chatic/design-system-theme', () => ({ useTheme: () => ({ theme: 'light', setTheme: () => undefined }) }));

const { Header } = await import('./Header');

const renderHeader = () =>
    render(
        <MemoryRouter>
            <Header />
        </MemoryRouter>
    );

describe('Header', () => {
    beforeAll(() => i18n.changeLanguage('en'));

    it('links to the plans and to sign-in where the subscription pages are open', () => {
        stage.open = true;
        renderHeader();

        expect(screen.getByRole('link', { name: 'View plans' }).getAttribute('href')).toBe('/subscription/plans');
        expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/subscription/login');
    });

    it('keeps the plans link but drops sign-in where the signed-in pages are shut', () => {
        stage.open = false;
        renderHeader();

        expect(screen.getByRole('link', { name: 'View plans' }).getAttribute('href')).toBe('/subscription/plans');
        expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    });

    it.each([
        ['/', 'en', 'KR', '/ko', 'ko'],
        ['/ko', 'ko', 'EN', '/', 'en'],
    ])('moves the home page from %s to its other language', async (from, lang, button, to, next) => {
        await i18n.changeLanguage(lang);
        const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
        render(
            <MemoryRouter initialEntries={[from]}>
                <Header />
                <Routes>
                    <Route path="*" element={<Where />} />
                </Routes>
            </MemoryRouter>
        );

        fireEvent.click(screen.getByRole('button', { name: button }));

        expect(screen.getByTestId('where').textContent).toBe(to);
        expect(i18n.language).toBe(next);
        await i18n.changeLanguage('en');
    });

    it('keeps the address of any other page when the language changes', async () => {
        await i18n.changeLanguage('en');
        const Where = () => <p data-testid="where">{useLocation().pathname}</p>;
        render(
            <MemoryRouter initialEntries={['/policy/terms']}>
                <Header />
                <Routes>
                    <Route path="*" element={<Where />} />
                </Routes>
            </MemoryRouter>
        );

        fireEvent.click(screen.getByRole('button', { name: 'KR' }));

        expect(screen.getByTestId('where').textContent).toBe('/policy/terms');
        await i18n.changeLanguage('en');
    });
});
