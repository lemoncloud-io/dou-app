import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let isError = false;
let native = true;
const completeFromHandoff = vi.fn();

vi.mock('@chatic/runtime-react', async () => {
    const { browserSignIn, fakeRuntimeModule } = await import('@chatic/runtime-react/testing');
    return fakeRuntimeModule({
        settings: {
            get: (key: string) =>
                ({ 'net.deeplink.desktopProtocol': 'chatic-dev', 'net.deeplink.tauriProtocol': 'dou-tauri-dev' })[key],
        },
        get signIn() {
            return {
                ...browserSignIn(),
                relayOAuth: {
                    openAuthorize: vi.fn(),
                    returnedCode: native ? ('complete' as const) : ('handoff' as const),
                    handoffLinks: null,
                },
            };
        },
    });
});
vi.mock('../hooks', () => ({
    useSocialLogin: () => ({ completeFromHandoff, isError }),
}));

import i18n from '../../../../i18n';
import { OAuthResponsePage } from './OAuthResponsePage';

const page = (search = 'code=abc&provider=google&nonce=n1') => (
    <MemoryRouter initialEntries={[`/oauth-response?${search}`]}>
        <OAuthResponsePage />
    </MemoryRouter>
);

const liveRegion = () => screen.getByRole('heading').closest('[aria-live="polite"]');

describe('OAuthResponsePage', () => {
    beforeEach(() => {
        isError = false;
        native = true;
        completeFromHandoff.mockReset().mockResolvedValue(false);
    });

    it('announces the move from signing in to failed through a live region', () => {
        const { rerender } = render(page());

        expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.signingIn'));

        isError = true;
        rerender(page());

        expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failedTitle'));
        expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failed'));
    });

    it('hands the code to the start-gated exchange when it lands inside the shell', () => {
        render(page());

        expect(completeFromHandoff).toHaveBeenCalledWith({ provider: 'google', code: 'abc', nonce: 'n1' });
    });

    it('returns to the account hub after a link, which leaves the session as it was', async () => {
        completeFromHandoff.mockResolvedValue('link');
        render(
            <MemoryRouter initialEntries={['/oauth-response?code=abc&provider=google&nonce=n1']}>
                <Routes>
                    <Route path="/oauth-response" element={<OAuthResponsePage />} />
                    <Route path="/account" element={<div data-testid="account-hub" />} />
                </Routes>
            </MemoryRouter>
        );

        expect(await screen.findByTestId('account-hub')).toBeTruthy();
    });

    it('offers the way back to Welcome inside the shell', () => {
        render(page('code=abc&provider=google'));

        expect(screen.getByRole('button', { name: i18n.t('auth.social.backToWelcome') })).toBeTruthy();
    });

    it('shows the failure screen and exchanges nothing when it arrives without a nonce inside the shell', () => {
        render(page('code=abc&provider=google'));

        expect(completeFromHandoff).not.toHaveBeenCalled();
        expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failedTitle'));
    });

    describe('in a plain browser', () => {
        const replace = vi.fn();
        const originalLocation = window.location;

        beforeEach(() => {
            native = false;
            replace.mockReset();
            sessionStorage.clear();
            Object.defineProperty(window, 'location', {
                configurable: true,
                value: { ...originalLocation, replace },
            });
        });

        afterEach(() => {
            Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
        });

        it('opens the app with the nonce it was given', () => {
            render(page());

            expect(replace).toHaveBeenCalledTimes(1);
            const link = new URL(replace.mock.calls[0][0]);
            expect(link.protocol).toBe('chatic-dev:');
            expect(Object.fromEntries(link.searchParams)).toEqual({ provider: 'google', code: 'abc', nonce: 'n1' });
            expect(completeFromHandoff).not.toHaveBeenCalled();
        });

        it('opens the app once per sign-in, not again when the tab is reloaded or restored', () => {
            const { unmount } = render(page());
            unmount();

            render(page());

            expect(replace).toHaveBeenCalledTimes(1);
            expect(screen.getByRole('link', { name: i18n.t('auth.social.openApp') })).toBeTruthy();
        });

        it('shows the failure screen and does not open the app when it arrives without a nonce', () => {
            render(page('code=abc&provider=google'));

            expect(replace).not.toHaveBeenCalled();
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failedTitle'));
        });

        it('points a failure back to the app instead of opening a copy of it in the browser', () => {
            render(page('code=abc&provider=google'));

            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failedInBrowser'));
            expect(screen.queryByRole('button', { name: i18n.t('auth.social.backToWelcome') })).toBeNull();
            const open = screen.getByRole('link', { name: i18n.t('auth.social.openApp') });
            expect(open.getAttribute('href')).toBe('chatic-dev://open');
        });

        it('opens the Tauri app when the hand-off names it', () => {
            render(page('code=abc&provider=google&nonce=n1&app=tauri'));

            expect(new URL(replace.mock.calls[0][0]).protocol).toBe('dou-tauri-dev:');
        });

        it('points a failed Tauri hand-off back to the Tauri app', () => {
            render(page('code=abc&provider=google&app=tauri'));

            const open = screen.getByRole('link', { name: i18n.t('auth.social.openApp') });
            expect(open.getAttribute('href')).toBe('dou-tauri-dev://open');
        });

        it('opens the channel app for an app name it does not know', () => {
            render(page('code=abc&provider=google&nonce=n1&app=evil'));

            expect(new URL(replace.mock.calls[0][0]).protocol).toBe('chatic-dev:');
        });
    });

    describe('for a command-line sign-in', () => {
        const replace = vi.fn();
        const originalLocation = window.location;
        const cli = (extra = '') => page(`code=abc&provider=google&nonce=n1&app=cli&port=53682${extra}`);

        beforeEach(() => {
            replace.mockReset();
            sessionStorage.clear();
            Object.defineProperty(window, 'location', {
                configurable: true,
                value: { ...originalLocation, replace },
            });
        });

        afterEach(() => {
            Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
        });

        const sendButton = () => screen.getByRole('button', { name: i18n.t('auth.social.sendToCli') });

        it('asks before sending anything, so a link someone else wrote sends nothing on its own', () => {
            native = false;
            render(cli());

            expect(replace).not.toHaveBeenCalled();
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.confirmCliTitle'));
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.confirmCliBody'));
            expect(screen.queryByRole('link')).toBeNull();
            expect(sendButton()).toBeTruthy();
        });

        it('returns the code to the loopback port once the person confirms', () => {
            native = false;
            render(cli());

            fireEvent.click(sendButton());

            expect(replace).toHaveBeenCalledTimes(1);
            const target = new URL(replace.mock.calls[0][0]);
            expect(target.origin).toBe('http://127.0.0.1:53682');
            expect(target.pathname).toBe('/oauth');
            expect(Object.fromEntries(target.searchParams)).toEqual({ provider: 'google', code: 'abc', nonce: 'n1' });
            expect(completeFromHandoff).not.toHaveBeenCalled();
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.handoffToCli'));
            expect(screen.queryByRole('button')).toBeNull();
        });

        it('sends the code once per sign-in, not again when the hand-off address is opened again', () => {
            native = false;
            const { unmount } = render(cli());
            fireEvent.click(sendButton());
            unmount();

            render(cli());

            expect(replace).toHaveBeenCalledTimes(1);
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.handoffToCli'));
            expect(screen.queryByRole('button')).toBeNull();
        });

        it.each([
            ['no port', 'code=abc&provider=google&nonce=n1&app=cli'],
            ['a port below 1024', 'code=abc&provider=google&nonce=n1&app=cli&port=80'],
            ['a port above 65535', 'code=abc&provider=google&nonce=n1&app=cli&port=70000'],
            ['a port that is not an integer', 'code=abc&provider=google&nonce=n1&app=cli&port=8080.5'],
            ['a host other than 127.0.0.1', 'code=abc&provider=google&nonce=n1&app=cli&port=53682&host=localhost'],
            ['an unknown provider', 'code=abc&provider=evil&nonce=n1&app=cli&port=53682'],
            ['no provider', 'code=abc&nonce=n1&app=cli&port=53682'],
            ['no nonce', 'code=abc&provider=google&app=cli&port=53682'],
            ['no code', 'provider=google&nonce=n1&app=cli&port=53682'],
        ])('shows the failure screen and redirects nowhere with %s', (_label, search) => {
            native = false;
            render(page(search));

            expect(replace).not.toHaveBeenCalled();
            expect(completeFromHandoff).not.toHaveBeenCalled();
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failedTitle'));
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failedForCli'));
            expect(screen.queryByRole('link')).toBeNull();
            expect(screen.queryByRole('button', { name: i18n.t('auth.social.sendToCli') })).toBeNull();
        });

        it.each([
            ['a good address', 'code=abc&provider=google&nonce=n1&app=cli&port=53682'],
            ['a refused address', 'code=abc&provider=google&nonce=n1&app=cli&port=80'],
        ])('refuses a command-line hand-off with %s inside the shell and offers the way back', (_label, search) => {
            native = true;
            render(page(search));

            expect(completeFromHandoff).not.toHaveBeenCalled();
            expect(replace).not.toHaveBeenCalled();
            expect(liveRegion()?.textContent).toContain(i18n.t('auth.social.failedTitle'));
            expect(screen.getByRole('button', { name: i18n.t('auth.social.backToWelcome') })).toBeTruthy();
            expect(screen.queryByRole('button', { name: i18n.t('auth.social.sendToCli') })).toBeNull();
        });
    });
});
