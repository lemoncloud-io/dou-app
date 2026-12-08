import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

let enabled = true;
let accountId: string | null = null;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../../storage', () => ({
    deviceStore: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    persistStorageOver: () => undefined,
}));
jest.mock('../../../hooks/useCloudAccess', () => ({
    useGuestCloudSaveEnabled: () => enabled,
    useSignedInAccountId: () => accountId,
}));
jest.mock('./GuestSignInButtons', () => ({
    GuestSignInButtons: ({ onStart }: { onStart: () => void }) => <button onClick={onStart}>sign-in</button>,
}));
jest.mock('./InfoHint', () => ({ InfoHint: ({ text }: { text: string }) => <span>{text}</span> }));

import { GuestSignInCard } from './GuestSignInCard';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

beforeEach(() => {
    enabled = true;
    accountId = null;
    useGuestCloudStore.setState({ cards: { room1: { cloudId: 'c1' } }, pendingSave: null });
});

describe('GuestSignInCard', () => {
    it('A1 B3: asks to sign in on the room joined without signing in, and remembers the cloud to save', () => {
        render(<GuestSignInCard channelId="room1" />);

        expect(screen.getByText('guestCloud.card.title')).toBeInTheDocument();
        fireEvent.click(screen.getByText('sign-in'));
        expect(useGuestCloudStore.getState().pendingSave).toEqual({ cloudId: 'c1', channelId: 'room1' });
    });

    it('B4: never shows again in that room once closed', () => {
        const { rerender } = render(<GuestSignInCard channelId="room1" />);

        fireEvent.click(screen.getByLabelText('common.close'));
        rerender(<GuestSignInCard channelId="room1" />);

        expect(screen.queryByTestId('guest-sign-in-card')).not.toBeInTheDocument();
    });

    it('B6 B8: shows the failed save line after signing in', () => {
        accountId = 'A';
        useGuestCloudStore.setState({ cards: { room1: { cloudId: 'c1', saveFailed: 'conflict' } } });
        render(<GuestSignInCard channelId="room1" />);

        expect(screen.getByText('guestCloud.autoSave.failed')).toBeInTheDocument();
        expect(screen.getByText('guestCloud.kind.blockedInfo')).toBeInTheDocument();
    });

    it('C1 H3: shows nothing in other rooms, once signed in, or with the flag off', () => {
        const { rerender } = render(<GuestSignInCard channelId="room2" />);
        expect(screen.queryByTestId('guest-sign-in-card')).not.toBeInTheDocument();

        accountId = 'A';
        rerender(<GuestSignInCard channelId="room1" />);
        expect(screen.queryByTestId('guest-sign-in-card')).not.toBeInTheDocument();

        accountId = null;
        enabled = false;
        rerender(<GuestSignInCard channelId="room1" />);
        expect(screen.queryByTestId('guest-sign-in-card')).not.toBeInTheDocument();
    });
});
