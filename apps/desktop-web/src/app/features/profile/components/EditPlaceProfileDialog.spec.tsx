import { useCallback, useState } from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SharedModule from '../../../shared';

const workEmail = vi.hoisted(() => ({
    current: { status: 'ready' as string, email: '', save: vi.fn(), retry: vi.fn() },
}));
vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'u1' }),
            useRuntimeProfile: () => ({ userName: 'Kim', photo: null }),
        },
        data: { useMyWorkEmail: () => workEmail.current },
    })
);

const load = vi.fn();
const setMyProfile = vi.fn();
const useFakeMyProfile = () => {
    const [isLoading, setIsLoading] = useState(false);
    const loadWhile = useCallback(async () => {
        setIsLoading(true);
        try {
            return await load();
        } finally {
            setIsLoading(false);
        }
    }, []);
    return { isLoading, load: loadWhile };
};
const useFakeSaveMyProfile = () => {
    const [isSaving, setIsSaving] = useState(false);
    const save = async (body: unknown) => {
        setIsSaving(true);
        try {
            return await setMyProfile(body);
        } finally {
            setIsSaving(false);
        }
    };
    return { isSaving, save };
};
vi.mock('../../../shared', async () => ({
    ...(await vi.importActual<typeof SharedModule>('../../../shared')),
    useMyProfile: () => useFakeMyProfile(),
    useSaveMyProfile: () => useFakeSaveMyProfile(),
    useCurrentPlace: () => ({ placeName: 'Lemon' }),
}));

import '../../../../i18n';
import { useSiteProfilesStore } from '../../../shared';
import { useEditPlaceProfileDialogStore } from '../stores';
import { EditPlaceProfileDialog } from './EditPlaceProfileDialog';

describe('EditPlaceProfileDialog focus after a failed save', () => {
    beforeEach(() => {
        load.mockResolvedValue(null);
        setMyProfile.mockRejectedValue(new Error('offline'));
        useSiteProfilesStore.setState({ profiles: { u1: { nick: 'Kimmy' } } });
        act(() => useEditPlaceProfileDialogStore.getState().open());
    });
    afterEach(() => {
        act(() => useEditPlaceProfileDialogStore.getState().close());
        useSiteProfilesStore.setState({ profiles: {} });
        vi.clearAllMocks();
    });

    it('puts focus back on the nickname field when Save fails', async () => {
        render(<EditPlaceProfileDialog />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy());
        await waitFor(() =>
            expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false)
        );
        const save = screen.getByRole('button', { name: 'Save' });
        save.focus();
        fireEvent.click(save);

        await screen.findByRole('alert');
        const nick = screen.getByLabelText('Nickname') as HTMLInputElement;
        await waitFor(() => expect(document.activeElement).toBe(nick));
        expect(nick.disabled).toBe(false);
    });

    it('puts focus back on the nickname field when switching to the account profile fails', async () => {
        render(<EditPlaceProfileDialog />);
        await waitFor(() =>
            expect((screen.getByRole('button', { name: 'Use account profile' }) as HTMLButtonElement).disabled).toBe(
                false
            )
        );
        const useAccount = screen.getByRole('button', { name: 'Use account profile' });
        useAccount.focus();
        fireEvent.click(useAccount);

        await screen.findByRole('alert');
        await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Nickname')));
    });

    it('focuses the nickname field once the opening load finishes', async () => {
        let settle: (profile: null) => void = () => undefined;
        load.mockReturnValue(new Promise<null>(resolve => (settle = resolve)));
        render(<EditPlaceProfileDialog />);

        const nick = screen.getByLabelText('Nickname') as HTMLInputElement;
        expect(nick.disabled).toBe(true);

        await act(async () => settle(null));

        await waitFor(() => expect(document.activeElement).toBe(nick));
        expect(nick.disabled).toBe(false);
    });
});

describe('EditPlaceProfileDialog work email', () => {
    const emailField = () => screen.getByLabelText('Work email (optional)') as HTMLInputElement;
    const saveButton = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    const type = (value: string) => fireEvent.change(emailField(), { target: { value } });
    const openDialog = async () => {
        const view = render(<EditPlaceProfileDialog />);
        await waitFor(() => expect(saveButton().disabled).toBe(false));
        return view;
    };

    beforeEach(() => {
        load.mockResolvedValue({ nick: 'Kimmy' });
        setMyProfile.mockResolvedValue(undefined);
        workEmail.current = { status: 'ready', email: '', save: vi.fn().mockResolvedValue(''), retry: vi.fn() };
        act(() => useEditPlaceProfileDialogStore.getState().openOnWorkEmail());
    });
    afterEach(() => {
        act(() => useEditPlaceProfileDialogStore.getState().close());
        vi.clearAllMocks();
    });

    it('starts on the email when opened to register one, and sends only the email', async () => {
        await openDialog();
        await waitFor(() => expect(document.activeElement).toBe(emailField()));
        type('kim@company.com');
        fireEvent.click(saveButton());

        await waitFor(() => expect(useEditPlaceProfileDialogStore.getState().isOpen).toBe(false));
        expect(workEmail.current.save).toHaveBeenCalledWith('kim@company.com');
        expect(setMyProfile).not.toHaveBeenCalled();
    });

    it('sends only the profile when the email did not change', async () => {
        await openDialog();
        fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: 'Lee' } });
        fireEvent.click(saveButton());

        await waitFor(() => expect(setMyProfile).toHaveBeenCalledWith(expect.objectContaining({ nick: 'Lee' })));
        expect(workEmail.current.save).not.toHaveBeenCalled();
    });

    it('stays open and writes no profile when the email fails', async () => {
        workEmail.current.save.mockRejectedValue(new Error('x'));
        await openDialog();
        fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: 'Lee' } });
        type('kim@company.com');
        fireEvent.click(saveButton());

        expect((await screen.findByRole('alert')).textContent).toContain('Could not save your work email');
        expect(setMyProfile).not.toHaveBeenCalled();
        expect(useEditPlaceProfileDialogStore.getState().isOpen).toBe(true);
    });

    it('sends the profile alone on a retry after the email was stored', async () => {
        const { rerender } = await openDialog();
        setMyProfile.mockRejectedValueOnce(new Error('offline'));
        fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: 'Lee' } });
        type('kim@company.com');
        fireEvent.click(saveButton());
        await screen.findByRole('alert');

        workEmail.current = { ...workEmail.current, email: 'kim@company.com' };
        rerender(<EditPlaceProfileDialog />);
        fireEvent.click(saveButton());
        await waitFor(() => expect(setMyProfile).toHaveBeenCalledTimes(2));
        expect(workEmail.current.save).toHaveBeenCalledTimes(1);
    });

    it('blocks a malformed address and names it only after the field is left', async () => {
        await openDialog();
        type('kim');
        expect(saveButton().disabled).toBe(true);
        expect(screen.queryByText('Check the email address.')).toBeNull();
        fireEvent.blur(emailField());
        expect(screen.getByText('Check the email address.')).toBeTruthy();
    });

    it('has no email field where the server has none', async () => {
        workEmail.current = { ...workEmail.current, status: 'unavailable' };
        await openDialog();
        expect(screen.queryByLabelText('Work email (optional)')).toBeNull();
    });
});
