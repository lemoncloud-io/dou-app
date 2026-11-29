import { useCallback, useState } from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as SharedModule from '../../../shared';

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'u1' }),
            useRuntimeProfile: () => ({ userName: 'Kim', photo: null }),
        },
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
