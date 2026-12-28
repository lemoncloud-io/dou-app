import '@testing-library/jest-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { prepareImage } from '@chatic/host-web-browser';

import { ProfileEditPage } from './ProfileEditPage';

const navigate = jest.fn();
const toast = jest.fn();
const updateProfile = jest.fn();
const mockHaptic = jest.fn();

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: Record<string, unknown>) => (opts?.max ? `${key}:${opts.max}` : key),
    }),
}));
jest.mock('react-router-dom', () => ({ unstable_useBlocker: () => ({ state: 'unblocked' }) }));
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn() },
}));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('@chatic/host-web-browser', () => ({ AVATAR_IMAGE: {}, prepareImage: jest.fn() }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('../hooks', () => ({ useUpdateProfile: () => ({ mutateAsync: updateProfile, isPending: false }) }));
const mockUser = { name: 'Raine', photo: '' };
jest.mock('../../../hooks', () => ({ useMyUser: () => mockUser }));
jest.mock('../../../bridge/haptics', () => ({ haptics: { play: (kind: string) => mockHaptic(kind) } }));
jest.mock('../../../ui/components', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
jest.mock('../../../ui/layouts', () => ({
    fixedViewportScreen: '',
    KeyboardAwareLayout: ({ header, footer, children }: Record<string, React.ReactNode>) => (
        <div>
            {header}
            {children}
            {footer}
        </div>
    ),
}));

beforeEach(() => {
    jest.clearAllMocks();
    mockUser.photo = '';
});

describe('ProfileEditPage', () => {
    it('tells a photo it could not read apart from one over the size limit', async () => {
        (prepareImage as jest.Mock).mockRejectedValueOnce(new Error('decode'));
        render(<ProfileEditPage />);
        const pick = (file: File) =>
            act(async () => {
                fireEvent.change(screen.getByTestId('photo-album-input'), { target: { files: [file] } });
            });
        const big = new File(['x'], 'big.png', { type: 'image/png' });
        Object.defineProperty(big, 'size', { value: 11 * 1024 * 1024 });

        await pick(new File(['x'], 'small.png', { type: 'image/png' }));
        expect(screen.getByText('photoSheet.readError')).toBeInTheDocument();
        expect(screen.queryByText('profileEdit.imageSizeError')).not.toBeInTheDocument();

        await pick(big);
        expect(screen.getByText('profileEdit.imageSizeError')).toBeInTheDocument();
        expect(screen.queryByText('photoSheet.readError')).not.toBeInTheDocument();
    });

    it('states the real name limit, 30 characters', () => {
        render(<ProfileEditPage />);

        expect(screen.getByText('profileEdit.nameHint:30')).toBeInTheDocument();
    });

    it('says the profile is set, then goes back, once a save succeeds', async () => {
        updateProfile.mockResolvedValue({});
        render(<ProfileEditPage />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Raine Lee' } });
        fireEvent.click(screen.getByText('profileEdit.save'));

        await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'profileEdit.saveSuccess' }));
        expect(updateProfile).toHaveBeenCalledWith({ name: 'Raine Lee', avatar: undefined });
        expect(navigate).toHaveBeenCalledWith(-1);
        expect(mockHaptic).toHaveBeenCalledWith('success');
    });

    it('asks for the photo to be cleared when it is removed', async () => {
        mockUser.photo = 'https://img/me.png';
        updateProfile.mockResolvedValue({});
        render(<ProfileEditPage />);

        fireEvent.click(screen.getByRole('button', { name: 'profileEdit.photoLabel' }));
        fireEvent.click(await screen.findByRole('button', { name: 'photoSheet.remove' }));
        fireEvent.click(screen.getByText('profileEdit.save'));

        await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ name: 'Raine', avatar: null }));
    });

    it('leaves the photo out of the request when only the name changed', async () => {
        mockUser.photo = 'https://img/me.png';
        updateProfile.mockResolvedValue({});
        render(<ProfileEditPage />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Raine Lee' } });
        fireEvent.click(screen.getByText('profileEdit.save'));

        await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ name: 'Raine Lee', avatar: undefined }));
    });

    it('stays put and says so when the save fails', async () => {
        updateProfile.mockRejectedValue(new Error('boom'));
        render(<ProfileEditPage />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Raine Lee' } });
        fireEvent.click(screen.getByText('profileEdit.save'));

        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith({ title: 'profileEdit.saveFailed', variant: 'destructive' })
        );
        expect(navigate).not.toHaveBeenCalled();
        expect(screen.getByRole('textbox')).toHaveValue('Raine Lee');
        expect(mockHaptic).toHaveBeenCalledTimes(1);
        expect(mockHaptic).toHaveBeenCalledWith('error');
    });
});
