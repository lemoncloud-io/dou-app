import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const state = {
    accountId: null as string | null,
    paired: false,
    invited: [] as { id?: string; name?: string; linkedAccount?: unknown }[],
};
const navigate = jest.fn();
let signIn: () => void = () => undefined;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: { session: { useIsPairedSession: () => state.paired } },
}));
jest.mock('../../../storage', () => ({
    deviceStore: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    persistStorageOver: () => undefined,
}));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('../../../navigation/stackDepth', () => ({ canGoBackInApp: () => true }));
jest.mock('../../../ui/components', () => ({
    PageHeader: ({ title }: { title: string }) => (
        <header>
            <button onClick={() => navigate(-1)}>common.back</button>
            <h1>{title}</h1>
        </header>
    ),
}));
jest.mock('../../../ui/components/SafeAreaBottomSpacer', () => ({ SafeAreaBottomSpacer: () => null }));
jest.mock('../../../hooks/useInvitedClouds', () => ({
    useInvitedClouds: () => ({ invitedClouds: state.invited, hasReadInvitedClouds: true }),
}));
jest.mock('../../../hooks/useCloudAccess', () => ({
    useGuestCloudSaveEnabled: () => true,
    useSignedInAccountId: () => state.accountId,
    signedInAccountId: () => state.accountId,
}));
jest.mock('../components/GuestSignInButtons', () => ({
    GuestSignInButtons: (props: { phoneNote?: string; onStart: () => void; onSignedIn: () => void }) => {
        signIn = props.onSignedIn;
        return (
            <>
                <button onClick={props.onStart}>guestCloud.signIn.google</button>
                <p>{props.phoneNote}</p>
            </>
        );
    },
}));

import { CloudMoveSignInPage } from './CloudMoveSignInPage';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

const renderPage = (cloudId = 'c1') =>
    render(
        <MemoryRouter initialEntries={['/', `/invite/move/${cloudId}`]} initialIndex={1}>
            <Routes>
                <Route path="/" element={<div>home</div>} />
                <Route path="/invite/move/:cloudId" element={<CloudMoveSignInPage />} />
            </Routes>
        </MemoryRouter>
    );

beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(state, { accountId: null, paired: false, invited: [{ id: 'c1', name: 'Team' }] });
    useGuestCloudStore.setState({ joins: {}, homeCardDismissed: false, pendingSave: null });
});

describe('CloudMoveSignInPage', () => {
    it('names the cloud that signing in will move, with the phone note under the buttons', () => {
        renderPage();

        expect(screen.getByRole('heading', { name: 'guestCloud.move.title' })).toBeInTheDocument();
        expect(screen.getByText('guestCloud.move.description')).toBeInTheDocument();
        expect(screen.getByText('guestCloud.move.cloudLabel')).toBeInTheDocument();
        expect(screen.getByText('Team')).toBeInTheDocument();
        expect(screen.getByText('guestCloud.move.phoneNote')).toBeInTheDocument();
    });

    it('marks the cloud to move when a sign-in starts', () => {
        renderPage();

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.signIn.google' }));

        expect(useGuestCloudStore.getState().pendingSave).toEqual({ cloudId: 'c1', via: 'move' });
    });

    it('goes back to home after the sign-in and leaves the move to run', () => {
        const { unmount } = renderPage();
        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.signIn.google' }));

        state.accountId = 'A';
        act(() => signIn());
        unmount();

        expect(navigate).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith(-1);
        expect(useGuestCloudStore.getState().pendingSave).toEqual({ cloudId: 'c1', via: 'move' });
    });

    it('moves nothing when the person goes back without signing in', () => {
        const { unmount } = renderPage();
        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.signIn.google' }));

        fireEvent.click(screen.getByRole('button', { name: 'common.back' }));
        unmount();

        expect(navigate).toHaveBeenCalledWith(-1);
        expect(useGuestCloudStore.getState().pendingSave).toBeNull();
    });

    it('goes home when the cloud has nothing left to move', () => {
        state.invited = [{ id: 'c1', name: 'Team', linkedAccount: { uid: 'A' } }];
        renderPage();

        expect(screen.getByText('home')).toBeInTheDocument();
    });

    it('goes home when opened while already signed in', () => {
        state.accountId = 'A';
        renderPage();

        expect(screen.getByText('home')).toBeInTheDocument();
    });

    it('goes home on a paired session', () => {
        state.paired = true;
        renderPage();

        expect(screen.getByText('home')).toBeInTheDocument();
    });
});
