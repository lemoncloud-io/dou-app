import { useCallback, useState, type ReactNode } from 'react';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as BrowserModule from '@chatic/host-web-browser';
import type { AvatarRef } from '@chatic/runtime-react';

import type * as SharedModule from '../../../shared';

const account = vi.hoisted(() => ({ avatar: { kind: 'none' } as AvatarRef }));
const avatarFile = vi.hoisted(() => vi.fn());
const prepareImage = vi.hoisted(() => vi.fn());
vi.mock('@chatic/host-web-browser', async () => ({
    ...(await vi.importActual<typeof BrowserModule>('@chatic/host-web-browser')),
    prepareImage,
}));

vi.mock('@chatic/runtime-react', async () =>
    (await import('@chatic/runtime-react/testing')).fakeRuntimeModule({
        session: {
            useSessionIdentity: () => ({ userId: 'u1' }),
            useRuntimeProfile: () => ({ userName: 'Kim', avatar: account.avatar }),
        },
        avatar: {
            avatarFile: (...args: unknown[]) => avatarFile(...args),
            AvatarSource: ({ children }: { children: (src?: string, reject?: () => void) => ReactNode }) =>
                children('data:shown'),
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
    const save = async (body: unknown, avatar?: unknown) => {
        setIsSaving(true);
        try {
            return await setMyProfile(body, await avatar);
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

describe('EditPlaceProfileDialog image', () => {
    const OWN = { nick: 'Kimmy', cid: 'cloud-a', uploadId: '7', thumbnail: 'data:old' };
    const open = async (profile: unknown) => {
        load.mockResolvedValue(profile);
        setMyProfile.mockResolvedValue({});
        act(() => useEditPlaceProfileDialogStore.getState().open());
        render(<EditPlaceProfileDialog />);
        await waitFor(() =>
            expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false)
        );
    };
    const saveAs = async (nick: string) => {
        fireEvent.change(screen.getByLabelText('Nickname'), { target: { value: nick } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(setMyProfile).toHaveBeenCalledTimes(1));
        return setMyProfile.mock.calls[0];
    };
    afterEach(() => {
        act(() => useEditPlaceProfileDialogStore.getState().close());
        account.avatar = { kind: 'none' };
        vi.clearAllMocks();
    });

    it('sends no image when only the nickname changed', async () => {
        await open(OWN);

        const [body, avatar] = await saveAs('Kay');

        expect(body).toStrictEqual({ nick: 'Kay', active: true });
        expect(avatar).toBeUndefined();
    });

    it('says the image was removed', async () => {
        await open(OWN);
        fireEvent.click(screen.getByRole('button', { name: 'Remove' }));

        expect((await saveAs('Kay'))[1]).toBeNull();
    });

    it('fills an empty profile with the bytes of the account photo', async () => {
        const file = new File(['x'], 'me.jpg', { type: 'image/jpeg' });
        account.avatar = { kind: 'upload', cid: 'default', uploadId: '3' };
        avatarFile.mockResolvedValue(file);
        prepareImage.mockResolvedValue({ avatar: 'data:me', file: { file, width: 150, height: 150 } });
        await open({ nick: 'Kimmy', cid: 'cloud-a' });

        expect((await saveAs('Kay'))[1]).toEqual({ file, dataUrl: 'data:me' });
        expect(avatarFile).toHaveBeenCalledWith(account.avatar);
    });

    it.each([
        ['the image was removed before', { nick: 'Kimmy', cid: 'cloud-a', uploadId: '', thumbnail: '' }],
        ['the server returns the removed image as null', { nick: 'Kimmy', cid: 'cloud-a', uploadId: null }],
        ['the profile could not be loaded', null],
    ])('does not fill in the account photo when %s', async (_, profile) => {
        account.avatar = { kind: 'upload', cid: 'default', uploadId: '3' };
        avatarFile.mockResolvedValue(new File(['x'], 'me.jpg', { type: 'image/jpeg' }));
        prepareImage.mockResolvedValue({ avatar: 'data:me', file: { file: new File(['x'], 'me.jpg') } });
        await open(profile);

        expect((await saveAs('Kay'))[1]).toBeUndefined();
        expect(avatarFile).not.toHaveBeenCalled();
    });

    it('keeps Save off until a picked photo is ready', async () => {
        const file = new File(['x'], 'new.jpg', { type: 'image/jpeg' });
        let ready: (value: unknown) => void = () => undefined;
        prepareImage.mockReturnValue(new Promise(resolve => (ready = resolve)));
        await open(OWN);
        const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;

        fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [file] } });
        await waitFor(() => expect(save.disabled).toBe(true));
        await act(async () => ready({ avatar: 'data:new', file: { file, width: 150, height: 150 } }));

        await waitFor(() => expect(save.disabled).toBe(false));
        expect((await saveAs('Kay'))[1]).toEqual({ file, dataUrl: 'data:new' });
    });

    it('leaves the image empty when the account photo cannot be read', async () => {
        account.avatar = { kind: 'inline', src: 'https://example.com/me.png' };
        avatarFile.mockResolvedValue(null);
        await open({ nick: 'Kimmy', cid: 'cloud-a' });

        expect((await saveAs('Kay'))[1]).toBeUndefined();
    });
});
