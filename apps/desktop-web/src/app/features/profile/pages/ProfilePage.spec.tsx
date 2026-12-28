import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import type * as SharedModule from '../../../shared';

const GUEST_UUID = 'de54529d-1c2b-4f3e-9a8b-7c6d5e4f3a2b';

const session = vi.hoisted(() => ({
    profile: { userName: '', photo: null as string | null, isGuest: false },
    relayUser: null as { uid?: string; email?: string; name?: string; userRole?: string } | null,
    activeUser: null as { uid?: string; email?: string } | null,
    socialLogin: false,
}));
const currentPlace = vi.hoisted(() => ({ value: { placeName: 'Lemon', placeId: 's1' as string | null } }));
const placeRead = vi.hoisted(() => ({
    load: vi.fn<() => Promise<{ nick?: string; thumbnail?: string } | null>>(),
}));
vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'u1' }),
            useRuntimeProfile: () => session.profile,
            getActiveSessionUser: () => session.activeUser,
            getRelaySessionUser: () => session.relayUser,
        },
    })
);
const socialStart = vi.hoisted(() => vi.fn());
vi.mock('../../auth', () => ({
    AppleIcon: () => null,
    GoogleIcon: () => null,
    isSocialLoginEnabled: () => session.socialLogin,
    phoneSignupNoteKey: () => 'auth.social.phoneSignupNote',
    useSocialLogin: () => ({ start: socialStart, isStarting: false }),
}));
vi.mock('../components', () => ({
    EditPlaceProfileDialog: () => null,
    PlaceChip: ({ name }: { name: string }) => <span>{name}</span>,
    WorkEmailRow: ({ onRegister }: { onRegister: () => void }) => <button onClick={onRegister}>register email</button>,
}));
vi.mock('../../../shared', async () => ({
    ...(await vi.importActual<typeof SharedModule>('../../../shared')),
    useSiteProfiles: () => undefined,
    useMyProfile: () => ({ load: placeRead.load }),
    useCurrentPlace: () => currentPlace.value,
}));

import i18n from '../../../../i18n';
import { useSiteProfilesStore } from '../../../shared';
import { useEditPlaceProfileDialogStore } from '../stores';
import { ProfilePage } from './ProfilePage';

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>;

describe('ProfilePage work email', () => {
    it('opens the edit dialog on the email field', async () => {
        useSiteProfilesStore.setState({ profiles: { u1: { nick: 'Kimmy' } } });
        placeRead.load.mockResolvedValue(null);
        render(<ProfilePage />, { wrapper });
        fireEvent.click(await screen.findByText('register email'));

        expect(useEditPlaceProfileDialogStore.getState()).toMatchObject({ isOpen: true, startsOnWorkEmail: true });
        act(() => useEditPlaceProfileDialogStore.getState().close());
        useSiteProfilesStore.setState({ profiles: {} });
        cleanup();
    });
});

describe('ProfilePage account name', () => {
    beforeEach(() => {
        useSiteProfilesStore.setState({ profiles: {} });
        placeRead.load.mockResolvedValue(null);
    });
    afterEach(() => {
        cleanup();
        session.relayUser = null;
    });

    it('names a guest "Guest" everywhere the account name shows, never by the UUID', async () => {
        session.profile = { userName: GUEST_UUID, photo: null, isGuest: true };
        session.relayUser = { name: GUEST_UUID, userRole: 'guest' };
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        expect(screen.queryByText(GUEST_UUID)).toBeNull();
        expect(screen.getAllByText('Guest')).toHaveLength(2);
    });

    it('shows a real account name as it is', async () => {
        session.profile = { userName: 'Kim', photo: null, isGuest: false };
        session.relayUser = { name: 'Kim' };
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        expect(screen.getAllByText('Kim')).toHaveLength(2);
    });
});

describe('ProfilePage account card inside a cloud', () => {
    beforeEach(() => {
        session.profile = { userName: 'Kim', photo: null, isGuest: false };
        session.socialLogin = true;
        session.activeUser = { uid: 'cloud-uid' };
        useSiteProfilesStore.setState({ profiles: {} });
        placeRead.load.mockResolvedValue(null);
    });
    afterEach(() => {
        cleanup();
        session.relayUser = null;
        session.activeUser = null;
        session.socialLogin = false;
    });

    it('shows the account email and id, and no Google sign-in, for a signed-in account', async () => {
        session.relayUser = { uid: 'account-uid', email: 'kim@example.com' };
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        expect(screen.getByText('kim@example.com')).toBeTruthy();
        expect(screen.getByText('account-uid')).toBeTruthy();
        expect(screen.queryByText('cloud-uid')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
    });

    it('leaves the account id selectable', async () => {
        session.relayUser = { uid: 'account-uid', email: 'kim@example.com' };
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        expect(screen.getByText('account-uid').closest('.select-text')).not.toBeNull();
    });

    it('names the account by its own name, and "This place" by the name the cloud knows', async () => {
        session.relayUser = { uid: 'account-uid', email: 'kim@example.com', name: 'Account Kim' };
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        expect(screen.getAllByText('Account Kim')).toHaveLength(1);
        expect(screen.getAllByText('Kim')).toHaveLength(1);
    });

    it('offers a guest Google sign-in, with the note for phone sign-ups', async () => {
        session.relayUser = { uid: 'account-uid', userRole: 'guest' };
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        const google = screen.getByRole('button', { name: 'Continue with Google' });
        const note = document.getElementById(google.getAttribute('aria-describedby') ?? '');
        expect(note?.textContent).toBe(i18n.t('auth.social.phoneSignupNote'));
    });

    it('offers no Google sign-in to a signed-in account without an email', async () => {
        session.relayUser = { uid: 'account-uid', userRole: 'user' };
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
    });

    describe('Apple guest sign-in', () => {
        it('offers a guest Apple sign-in beside Google, under the same note', async () => {
            session.relayUser = { uid: 'account-uid', userRole: 'guest' };
            render(<ProfilePage />, { wrapper });
            await screen.findByRole('button', { name: 'Set up' });

            const apple = screen.getByRole('button', { name: 'Continue with Apple' });
            const google = screen.getByRole('button', { name: 'Continue with Google' });
            expect(apple.getAttribute('aria-describedby')).toBe(google.getAttribute('aria-describedby'));
            fireEvent.click(apple);
            expect(socialStart).toHaveBeenCalledWith('apple');
        });

        it('offers a guest no Apple sign-in when social login is off', async () => {
            session.socialLogin = false;
            session.relayUser = { uid: 'account-uid', userRole: 'guest' };
            render(<ProfilePage />, { wrapper });
            await screen.findByRole('button', { name: 'Set up' });

            expect(screen.queryByRole('button', { name: 'Continue with Apple' })).toBeNull();
            expect(screen.queryByRole('button', { name: 'Continue with Google' })).toBeNull();
        });

        it('offers no Apple sign-in to a signed-in account', async () => {
            session.relayUser = { uid: 'account-uid', email: 'kim@example.com' };
            render(<ProfilePage />, { wrapper });
            await screen.findByRole('button', { name: 'Set up' });

            expect(screen.queryByRole('button', { name: 'Continue with Apple' })).toBeNull();
        });
    });
});

describe('ProfilePage account link', () => {
    beforeEach(() => {
        session.profile = { userName: 'Kim', photo: null, isGuest: false };
        session.relayUser = { uid: 'account-uid', email: 'kim@example.com' };
        useSiteProfilesStore.setState({ profiles: {} });
        placeRead.load.mockResolvedValue(null);
    });
    afterEach(() => {
        cleanup();
        session.relayUser = null;
    });

    it('opens the Account hub from the account card', async () => {
        render(
            <MemoryRouter initialEntries={['/profile']}>
                <Routes>
                    <Route path="/profile" element={<ProfilePage />} />
                    <Route path="/account" element={<div data-testid="account-hub" />} />
                </Routes>
            </MemoryRouter>
        );
        await screen.findByRole('button', { name: 'Set up' });

        fireEvent.click(screen.getByRole('button', { name: i18n.t('profile.manageAccount') }));

        expect(screen.getByTestId('account-hub')).toBeTruthy();
    });
});

describe('ProfilePage "This place" card', () => {
    beforeEach(() => {
        session.profile = { userName: 'Kim', photo: null, isGuest: false };
        useSiteProfilesStore.setState({ profiles: {} });
    });
    afterEach(cleanup);

    it('draws neither state until my place profile is read, then the right one', async () => {
        let settle: (profile: { nick?: string } | null) => void = () => undefined;
        placeRead.load.mockReturnValue(new Promise(resolve => (settle = resolve)));
        render(<ProfilePage />, { wrapper });

        expect(screen.queryByRole('button', { name: 'Set up' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();

        await act(async () => settle({ nick: 'Kimmy' }));

        expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
        expect(screen.getByText('Kimmy')).toBeTruthy();
        expect(screen.getByText('How you appear in Lemon.')).toBeTruthy();
    });

    it('offers "Set up" once the read finds no place profile', async () => {
        placeRead.load.mockResolvedValue(null);
        render(<ProfilePage />, { wrapper });

        expect(await screen.findByRole('button', { name: 'Set up' })).toBeTruthy();
        expect(screen.getByText('Using your account profile here.')).toBeTruthy();
    });

    it('draws at once when the cache already holds my place profile', () => {
        placeRead.load.mockReturnValue(new Promise(() => undefined));
        useSiteProfilesStore.setState({ profiles: { u1: { nick: 'Kimmy' } } });
        render(<ProfilePage />, { wrapper });

        expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    });

    it('marks a nameless account with the same "?" the edit dialog uses', async () => {
        session.profile = { userName: '', photo: null, isGuest: false };
        placeRead.load.mockResolvedValue(null);
        render(<ProfilePage />, { wrapper });
        await screen.findByRole('button', { name: 'Set up' });

        expect(screen.getByText('?')).toBeTruthy();
    });
});

describe('ProfilePage place-profile section', () => {
    beforeEach(() => {
        session.profile = { userName: 'Kim', photo: null, isGuest: false };
        useSiteProfilesStore.setState({ profiles: {} });
        placeRead.load.mockResolvedValue(null);
    });
    afterEach(() => {
        cleanup();
        currentPlace.value = { placeName: 'Lemon', placeId: 's1' };
    });

    it('is not offered when no place is selected', async () => {
        currentPlace.value = { placeName: '', placeId: null };
        render(<ProfilePage />, { wrapper });
        await act(async () => undefined);

        expect(screen.queryByRole('heading', { name: 'This place' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Set up' })).toBeNull();
        expect(screen.getByRole('heading', { name: 'Account' })).toBeTruthy();
    });

    it('is offered inside a place', async () => {
        render(<ProfilePage />, { wrapper });

        expect(screen.getByRole('heading', { name: 'This place' })).toBeTruthy();
        expect(await screen.findByRole('button', { name: 'Set up' })).toBeTruthy();
    });
});
