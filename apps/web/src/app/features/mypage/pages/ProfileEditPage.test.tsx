import '@testing-library/jest-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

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
jest.mock('@chatic/logger', () => ({
    logger: { error: jest.fn(), warn: jest.fn() },
}));
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('@chatic/host-web-browser', () => ({ AVATAR_IMAGE: {}, prepareImage: jest.fn() }));
jest.mock('@chatic/design-system-primitives/components/ui/use-toast', () => ({ useToast: () => ({ toast }) }));
jest.mock('../hooks', () => ({ useUpdateProfile: () => ({ mutateAsync: updateProfile, isPending: false }) }));
jest.mock('../../../hooks', () => ({ useMyUser: () => ({ name: 'Raine', photo: '' }) }));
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

beforeEach(() => jest.clearAllMocks());

describe('ProfileEditPage', () => {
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

    it('stays put and says so when the save fails', async () => {
        updateProfile.mockRejectedValue(new Error('boom'));
        render(<ProfileEditPage />);

        fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Raine Lee' } });
        fireEvent.click(screen.getByText('profileEdit.save'));

        await waitFor(() =>
            expect(toast).toHaveBeenCalledWith({ title: 'placeProfileEdit.saveError', variant: 'destructive' })
        );
        expect(navigate).not.toHaveBeenCalled();
        expect(mockHaptic).not.toHaveBeenCalled();
    });
});
