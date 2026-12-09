import '@testing-library/jest-dom';

import { act, render, screen } from '@testing-library/react';

let accountId: string | null = null;
let candidates: { id: string; checked: boolean }[] = [];
const save = jest.fn();
const toast = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('../../../storage', () => ({
    deviceStore: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    persistStorageOver: () => undefined,
}));
jest.mock('../../../hooks/useCloudAccess', () => ({
    useGuestCloudSaveEnabled: () => true,
    useSignedInAccountId: () => accountId,
}));
jest.mock('../hooks/useGuestCloudSave', () => ({
    useGuestCloudSave: () => ({ enabled: true, candidates, save, joinedFetched: true }),
}));
jest.mock('../../auth/components/LinkCloudsScreen', () => ({
    LinkCloudsScreen: ({ justSignedIn }: { justSignedIn: boolean }) => (
        <div>{justSignedIn ? 'save-sheet after sign-in' : 'save-sheet'}</div>
    ),
}));

import { GuestCloudSaveRunner } from './GuestCloudSaveRunner';
import { useGuestCloudStore } from '../stores/useGuestCloudStore';

const signIn = async (rerender: (ui: React.ReactElement) => void) => {
    accountId = 'A';
    await act(async () => rerender(<GuestCloudSaveRunner />));
};

beforeEach(() => {
    jest.clearAllMocks();
    accountId = null;
    candidates = [];
    useGuestCloudStore.setState({
        cards: { room1: { cloudId: 'c1' } },
        pendingSave: { cloudId: 'c1', channelId: 'room1' },
        sheetOpen: false,
    });
});

describe('GuestCloudSaveRunner', () => {
    it('B1 E5: saves the cloud from the card after sign-in and shows no picker when nothing else is left', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'saved' }]);
        candidates = [{ id: 'c1', checked: true }];
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(save).toHaveBeenCalledWith(['c1']);
        expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.autoSave.saved' });
        expect(useGuestCloudStore.getState().cards.room1).toBeUndefined();
        expect(screen.queryByText('save-sheet')).not.toBeInTheDocument();
    });

    it('B9: opens the picker for the other device clouds after the automatic save', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'saved' }]);
        candidates = [
            { id: 'c1', checked: true },
            { id: 'c2', checked: true },
        ];
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(screen.getByText('save-sheet after sign-in')).toBeInTheDocument();
    });

    it('opens the move screen without the signed-in badge when asked from elsewhere later', async () => {
        accountId = 'A';
        candidates = [{ id: 'c2', checked: true }];
        render(<GuestCloudSaveRunner />);

        await act(async () => useGuestCloudStore.setState({ sheetOpen: true }));

        expect(screen.getByText('save-sheet')).toBeInTheDocument();
    });

    it('B6 B8: keeps the room usable and marks the card when the automatic save fails', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'conflict' }]);
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(useGuestCloudStore.getState().cards.room1).toEqual({ cloudId: 'c1', saveFailed: 'conflict' });
    });

    it('C1: does nothing for a session that was already signed in', async () => {
        accountId = 'A';
        render(<GuestCloudSaveRunner />);
        await act(async () => undefined);

        expect(save).not.toHaveBeenCalled();
    });
});
