import { render, screen } from '@testing-library/react';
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
                ({
                    'net.deeplink.desktopProtocol': 'chatic-dev',
                    'net.deeplink.tauriProtocol': 'dou-tauri-dev',
                    'net.deeplink.studioProtocol': 'dou-studio-dev',
                })[key],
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

        it('opens DoU Studio when the hand-off names it', () => {
            render(page('code=abc&provider=google&nonce=n1&app=studio'));

            expect(new URL(replace.mock.calls[0][0]).protocol).toBe('dou-studio-dev:');
        });

        it('points a failed DoU Studio hand-off back to DoU Studio', () => {
            render(page('code=abc&provider=google&app=studio'));

            const open = screen.getByRole('link', { name: i18n.t('auth.social.openApp') });
            expect(open.getAttribute('href')).toBe('dou-studio-dev://open');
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
});
