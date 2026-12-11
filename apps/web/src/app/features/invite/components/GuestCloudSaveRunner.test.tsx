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
    LinkCloudsScreen: ({ candidates: rows, justSignedIn }: { candidates: { id: string }[]; justSignedIn: boolean }) => (
        <div>
            {justSignedIn ? 'save-sheet after sign-in' : 'save-sheet'} {rows.map(row => row.id).join(',')}
        </div>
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
        joins: { c1: { at: 1 } },
        pendingSave: { cloudId: 'c1', via: 'move' },
        signInStartedAt: Date.now(),
        sheetOpen: false,
    });
});

describe('GuestCloudSaveRunner', () => {
    it('stays closed when the sign-in it recorded was started too long ago to be this one', async () => {
        useGuestCloudStore.setState({ pendingSave: null, signInStartedAt: Date.now() - 11 * 60 * 1000 });
        candidates = [{ id: 'c2', checked: true }];
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(screen.queryByText(/save-sheet/)).not.toBeInTheDocument();
        expect(useGuestCloudStore.getState().signInStartedAt).toBeNull();
    });

    it('opens once after a started sign-in and not again when the account reappears later', async () => {
        useGuestCloudStore.setState({ pendingSave: null });
        candidates = [{ id: 'c2', checked: true }];
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);
        expect(screen.getByText('save-sheet after sign-in c2')).toBeInTheDocument();
        expect(useGuestCloudStore.getState().signInStartedAt).toBeNull();

        await act(async () => useGuestCloudStore.setState({ sheetOpen: false }));
        accountId = null;
        await act(async () => rerender(<GuestCloudSaveRunner />));
        await signIn(rerender);

        expect(screen.queryByText(/save-sheet/)).not.toBeInTheDocument();
    });

    it('stays closed when the account appears on an app start with no sign-in started', async () => {
        useGuestCloudStore.setState({ pendingSave: null, signInStartedAt: null });
        candidates = [{ id: 'c2', checked: true }];
        const { rerender } = render(<GuestCloudSaveRunner />);

        accountId = 'A';
        await act(async () => rerender(<GuestCloudSaveRunner />));

        expect(screen.queryByText(/save-sheet/)).not.toBeInTheDocument();
        expect(useGuestCloudStore.getState().sheetOpen).toBe(false);
        expect(save).not.toHaveBeenCalled();
    });

    it('B1 E5: moves the cloud from the sign-in screen after sign-in and shows no picker when nothing else is left', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'saved' }]);
        candidates = [{ id: 'c1', checked: true }];
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(save).toHaveBeenCalledWith(['c1']);
        expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.move.linked' });
        expect(useGuestCloudStore.getState().joins.c1).toBeUndefined();
        expect(screen.queryByText(/save-sheet/)).not.toBeInTheDocument();
    });

    it('B9: opens the picker for the other device clouds after the automatic save', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'saved' }]);
        candidates = [
            { id: 'c1', checked: true },
            { id: 'c2', checked: true },
        ];
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(screen.getByText('save-sheet after sign-in c2')).toBeInTheDocument();
    });

    it('opens the move screen without the signed-in badge when asked from elsewhere later', async () => {
        accountId = 'A';
        candidates = [{ id: 'c2', checked: true }];
        render(<GuestCloudSaveRunner />);

        await act(async () => useGuestCloudStore.setState({ sheetOpen: true }));

        expect(screen.getByText('save-sheet c2')).toBeInTheDocument();
    });

    it('leaves the cloud it just handled off the picker even before the device records catch up', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'conflict' }]);
        candidates = [
            { id: 'c1', checked: true },
            { id: 'c2', checked: true },
        ];
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(save).toHaveBeenCalledTimes(1);
        expect(screen.getByText('save-sheet after sign-in c2')).toBeInTheDocument();
    });

    it('keeps the move screen up with its rows after every row has a result and none is left to offer', async () => {
        accountId = 'A';
        candidates = [{ id: 'c2', checked: true }];
        const { rerender } = render(<GuestCloudSaveRunner />);
        await act(async () => useGuestCloudStore.setState({ sheetOpen: true }));

        candidates = [];
        await act(async () => rerender(<GuestCloudSaveRunner />));

        expect(screen.getByText('save-sheet c2')).toBeInTheDocument();
    });

    it('B6 B8: says the move failed and keeps the cloud on this phone', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'conflict' }]);
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.move.failed', variant: 'destructive' });
        expect(useGuestCloudStore.getState().joins.c1).toEqual({ at: 1 });
    });

    it('says the move failed when the cloud can no longer be reached', async () => {
        save.mockResolvedValue([{ id: 'c1', outcome: 'hidden' }]);
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.move.failed', variant: 'destructive' });
    });

    it('keeps the save wording for a save started from the cloud list', async () => {
        useGuestCloudStore.setState({ pendingSave: { cloudId: 'c1' } });
        save.mockResolvedValue([{ id: 'c1', outcome: 'saved' }]);
        const { rerender } = render(<GuestCloudSaveRunner />);

        await signIn(rerender);

        expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.autoSave.saved' });
    });

    it('C1: does nothing for a session that was already signed in', async () => {
        accountId = 'A';
        render(<GuestCloudSaveRunner />);
        await act(async () => undefined);

        expect(save).not.toHaveBeenCalled();
    });
});
