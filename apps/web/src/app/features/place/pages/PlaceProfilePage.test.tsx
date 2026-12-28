import '@testing-library/jest-dom';

import { fireEvent, render, screen } from '@testing-library/react';

const navigate = jest.fn();
let mockProfile: { nick?: string; thumbnail?: string } | null = null;
let mockAccount: { name?: string; email?: string; photo?: string } | null = null;

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('react-router-dom', () => ({ useParams: () => ({ placeId: 'p1' }) }));
jest.mock('@chatic/runtime-react', () =>
    require('@chatic/runtime-react/testing').fakeRuntimeModule({
        avatar: {
            AvatarSource: ({
                avatar,
                children,
            }: {
                avatar?: { src?: string };
                children: (src?: string) => React.ReactNode;
            }) => (
                <div data-testid="photo-source">
                    {children(avatar?.src)}
                    {avatar?.src}
                </div>
            ),
        },
    })
);
jest.mock('../../../navigation/usePageTransition', () => ({ useNavigateWithTransition: () => navigate }));
jest.mock('../../../hooks', () => ({
    useActivePlaceName: () => 'Design team',
    useMyProfile: () => ({ profile: mockProfile }),
    useMyUser: () => mockAccount,
    usePlaceProfileAbsent: () => ({ absent: !mockProfile }),
}));
jest.mock('../../../ui', () => ({
    PageHeader: ({ rightAction }: { rightAction: React.ReactNode }) => <header>{rightAction}</header>,
}));
jest.mock('../../../ui/components/SafeAreaBottomSpacer', () => ({ SafeAreaBottomSpacer: () => null }));
jest.mock('../components/WorkEmailSection', () => ({
    WorkEmailSection: ({ onRegister }: { onRegister: () => void }) => <button onClick={onRegister}>register</button>,
}));

import { PlaceProfilePage } from './PlaceProfilePage';

beforeEach(() => {
    jest.clearAllMocks();
    mockProfile = { nick: 'Kim' };
    mockAccount = { name: 'Account Kim', email: 'signup@home.com' };
});

describe('PlaceProfilePage', () => {
    it('shows the place profile and the sign-up email with who can see it', () => {
        render(<PlaceProfilePage />);

        expect(screen.getByText('Kim')).toBeInTheDocument();
        expect(screen.getByText('Design team')).toBeInTheDocument();
        expect(screen.getByText('signup@home.com')).toBeInTheDocument();
        expect(screen.getByText('workEmail.signupHint')).toBeInTheDocument();
    });

    it('falls back to the account name without a place profile, and drops the account card without an email', () => {
        mockProfile = null;
        mockAccount = { name: 'Account Kim', photo: 'data:account' };
        render(<PlaceProfilePage />);

        expect(screen.getByTestId('photo-source')).toHaveTextContent('data:account');
        expect(screen.getByText('Account Kim')).toBeInTheDocument();
        expect(screen.queryByText('workEmail.sectionAccount')).not.toBeInTheDocument();
    });

    it('opens the edit page, on the email field from the register row', () => {
        render(<PlaceProfilePage />);

        fireEvent.click(screen.getByText('workEmail.edit'));
        expect(navigate).toHaveBeenLastCalledWith('/place/p1/settings/profile/edit', undefined);
        fireEvent.click(screen.getByText('register'));
        expect(navigate).toHaveBeenLastCalledWith('/place/p1/settings/profile/edit', {
            state: { focus: 'workEmail' },
        });
    });
});
