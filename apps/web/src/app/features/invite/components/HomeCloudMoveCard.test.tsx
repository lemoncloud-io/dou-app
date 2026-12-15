import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

const state = {
    enabled: true,
    accountId: null as string | null,
    paired: false,
    selectedCloudId: 'default' as string | null,
    invited: [] as { id?: string; cid?: string; name?: string; linkedAccount?: unknown }[],
};
const navigate = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/runtime-react', () => ({
    runtime: {
        session: {
            useIsPairedSession: () => state.paired,
            useSessionSelection: () => ({ selectedCloudId: state.selectedCloudId, selectedSiteId: null }),
        },
    },
}));
jest.mock('@chatic/design-system-assets/icons', () => ({ IconClose: () => null }));
const mockWritten: { state: { pendingSave?: unknown } }[] = [];
jest.mock('../../../storage', () => ({
    deviceStore: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    persistStorageOver: () => ({
        getItem: () => null,
        setItem: (_name: string, value: { state: { pendingSave?: unknown } }) => mockWritten.push(value),
        removeItem: () => undefined,
    }),
}));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('../../../hooks/useInvitedClouds', () => ({
    useInvitedClouds: () => ({ invitedClouds: state.invited, hasReadInvitedClouds: true }),
}));
jest.mock('../../../hooks/useCloudAccess', () => ({
    useGuestCloudSaveEnabled: () => state.enabled,
    useSignedInAccountId: () => state.accountId,
}));

import { HomeCloudMoveCard } from './HomeCloudMoveCard';
import { pickCloudToMove, useHomeCloudMoveCard } from '../hooks/useCloudMove';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

const Card = () => {
    const { cloud, ready } = useHomeCloudMoveCard();
    return <HomeCloudMoveCard cloud={cloud} ready={ready} />;
};
const card = () => screen.queryByTestId('home-cloud-move-card');

beforeEach(() => {
    jest.clearAllMocks();
    Object.assign(state, {
        enabled: true,
        accountId: null,
        paired: false,
        selectedCloudId: 'default',
        invited: [{ id: 'c1', name: 'Team' }],
    });
    useGuestCloudStore.setState({ joins: {}, homeCardDismissed: false, pendingSave: null });
});

describe('HomeCloudMoveCard', () => {
    it('shows one sign-in card while a cloud joined without sign-in is on this device', () => {
        render(<Card />);

        expect(card()).toBeInTheDocument();
        expect(screen.getByText('guestCloud.card.title')).toBeInTheDocument();
        expect(screen.getAllByRole('button', { name: 'guestCloud.card.signIn' })).toHaveLength(1);
    });

    it('opens the sign-in screen for that cloud', () => {
        render(<Card />);

        fireEvent.click(screen.getByRole('button', { name: 'guestCloud.card.signIn' }));

        expect(navigate).toHaveBeenCalledWith('/invite/move/c1');
        expect(useGuestCloudStore.getState().pendingSave).toBeNull();
    });

    it('stays closed once the close button is pressed', () => {
        const { rerender } = render(<Card />);

        fireEvent.click(screen.getByRole('button', { name: 'common.close' }));
        rerender(<Card />);

        expect(card()).not.toBeInTheDocument();
        expect(useGuestCloudStore.getState().homeCardDismissed).toBe(true);
    });

    it('shows nothing on a paired session', () => {
        state.paired = true;
        render(<Card />);

        expect(card()).not.toBeInTheDocument();
    });

    it('shows nothing when every cloud on this device is already moved to an account', () => {
        state.invited = [{ id: 'c1', name: 'Team', linkedAccount: { uid: 'A' } }];
        render(<Card />);

        expect(card()).not.toBeInTheDocument();
    });

    it('shows nothing once signed in, when the save screen takes over', () => {
        state.accountId = 'A';
        render(<Card />);

        expect(card()).not.toBeInTheDocument();
    });

    it('shows nothing with the save flag off', () => {
        state.enabled = false;
        render(<Card />);

        expect(card()).not.toBeInTheDocument();
    });
});

describe('the stored pending move', () => {
    it('is never written to device storage, so a later unrelated sign-in cannot move the cloud', () => {
        useGuestCloudStore.getState().setPendingSave({ cloudId: 'c1', via: 'move' });
        expect(mockWritten.at(-1)?.state.pendingSave).toBeNull();
        expect(useGuestCloudStore.getState().pendingSave).toEqual({ cloudId: 'c1', via: 'move' });

        useGuestCloudStore.getState().setPendingSave({ cloudId: 'c1' });
        expect(mockWritten.at(-1)?.state.pendingSave).toEqual({ cloudId: 'c1' });
    });
});

describe('pickCloudToMove', () => {
    const clouds = [{ id: 'c1' }, { id: 'c2', cid: 'c2' }, { id: 'c3' }];

    it('prefers the cloud that is open', () => {
        expect(pickCloudToMove(clouds, 'c3', { c2: { at: 9 } })?.id).toBe('c3');
    });

    it('falls back to the cloud joined most recently, then to the first', () => {
        expect(pickCloudToMove(clouds, 'default', { c1: { at: 1 }, c2: { at: 9 } })?.id).toBe('c2');
        expect(pickCloudToMove(clouds, 'default', {})?.id).toBe('c1');
    });

    it('picks nothing when there is nothing to move', () => {
        expect(pickCloudToMove([], 'c1', {})).toBeNull();
    });
});
