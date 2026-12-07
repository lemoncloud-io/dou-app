import '@testing-library/jest-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

const state = { accountId: null as string | null, candidates: [] as { id: string }[] };
const save = jest.fn();
const toast = jest.fn();
const setSheetOpen = jest.fn();

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('../../../hooks/useCloudAccess', () => ({ useSignedInAccountId: () => state.accountId }));
jest.mock('../hooks/useGuestCloudSave', () => ({
    useGuestCloudSave: () => ({ enabled: true, save, candidates: state.candidates }),
}));
jest.mock('../stores/useGuestCloudStore', () => ({
    useGuestCloudStore: (pick: (s: { setSheetOpen: typeof setSheetOpen }) => unknown) => pick({ setSheetOpen }),
}));
jest.mock('./InfoHint', () => ({ InfoHint: () => null }));
jest.mock('./GuestCloudLoginSheet', () => ({
    GuestCloudLoginSheet: ({ cloudName, onClose }: { cloudName?: string; onClose: () => void }) => (
        <div role="dialog">
            sheet {cloudName}
            <button onClick={onClose}>close</button>
        </div>
    ),
}));

import { GuestCloudRowActions } from './GuestCloudRowActions';

describe('GuestCloudRowActions', () => {
    beforeEach(() => {
        state.accountId = null;
        state.candidates = [];
        save.mockReset();
        toast.mockReset();
        setSheetOpen.mockReset();
    });

    it('E3: signed in, Save saves at once and says so', async () => {
        state.accountId = 'A';
        save.mockResolvedValue([{ id: 'c1', outcome: 'saved' }]);
        render(<GuestCloudRowActions cloudId="c1" cloudName="One" />);

        await act(async () => fireEvent.click(screen.getByTestId('guest-cloud-save-c1')));

        expect(save).toHaveBeenCalledWith(['c1']);
        expect(toast).toHaveBeenCalledWith({ title: 'guestCloud.autoSave.saved', variant: undefined });
        expect(setSheetOpen).not.toHaveBeenCalled();
    });

    it('E5 B9: opens the save screen after a row save when other candidates remain', async () => {
        state.accountId = 'A';
        state.candidates = [{ id: 'c1' }, { id: 'c2' }];
        save.mockResolvedValue([{ id: 'c1', outcome: 'saved' }]);
        render(<GuestCloudRowActions cloudId="c1" />);

        await act(async () => fireEvent.click(screen.getByTestId('guest-cloud-save-c1')));

        expect(setSheetOpen).toHaveBeenCalledWith(true);
    });

    it('E4 E6: signed out, Save opens the sign-in sheet named for the cloud, and closing it changes nothing', () => {
        render(<GuestCloudRowActions cloudId="c1" cloudName="One" />);

        fireEvent.click(screen.getByTestId('guest-cloud-save-c1'));
        expect(screen.getByRole('dialog')).toHaveTextContent('sheet One');
        expect(save).not.toHaveBeenCalled();

        fireEvent.click(screen.getByText('close'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(save).not.toHaveBeenCalled();
    });
});
